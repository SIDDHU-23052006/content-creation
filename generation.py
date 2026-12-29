"""Server-side model routing. Never return or log provider credentials or upstream payloads."""
import json
import os
import re
import time
import urllib.request
import urllib.error
from hashlib import sha256
from threading import Lock
from datetime import datetime, timezone, timedelta

ORDER = {
    "openai": ("openai", "gemini", "mistral"),
    "gemini": ("gemini", "openai", "mistral"),
    "mistral": ("mistral", "openai", "gemini"),
}
ALIASES = {"gpt-3.4": "openai", "flash-2.5": "gemini"}
KEY_NAMES = {
    "openai": ("OPENAI_API_KEY", "VITE_OPENAI_API_KEY"),
    "gemini": ("GEMINI_API_KEY", "VITE_GEMINI_API_KEY"),
    "mistral": ("HF_TOKEN", "HF_API_KEY", "VITE_HF_API_KEY"),
}
DEFAULT_MODELS = {
    "openai": ("OPENAI_MODEL", "gpt-5-mini"),
    "gemini": ("GEMINI_MODEL", "gemini-3.5-flash-lite"),
    "mistral": ("HF_MODEL", "mistralai/NemoChonk-Nano-95B-A7B-Preview"),
}
SYSTEM = "You are an expert AI content creator. Return only the requested content in plain text."
MAX_PROMPT = 16000
MAX_TOKENS = 1500
class RateLimitError(Exception):
    pass

class QuotaUnavailable(Exception):
    pass

class ProviderUnavailable(Exception):
    pass

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

OPENER = urllib.request.build_opener(NoRedirect())
_local_counts = {}
_local_lock = Lock()

def get_provider_config(provider):
    key = next((os.environ.get(n) for n in KEY_NAMES[provider] if os.environ.get(n)), None)
    env, default = DEFAULT_MODELS[provider]
    model = os.environ.get(env, default)
    if not key or not re.fullmatch(r"[A-Za-z0-9_.:/-]{1,160}", model):
        return None
    return key, model

def _reserve_counter(collection, counter, limit):
    """Atomic across production instances; no read/modify/write race."""
    from pymongo import ReturnDocument
    now = datetime.now(timezone.utc)
    doc = collection.find_one_and_update(
        {"_id": counter}, {"$inc": {"count": 1}, "$setOnInsert": {"expiresAt": now + timedelta(days=2)}},
        upsert=True, return_document=ReturnDocument.AFTER,
    )
    if doc["count"] > limit:
        raise RateLimitError

def reserve_generation(collection, ip, production, now=None):
    """Fail closed in a scaled deployment if a durable quota store is unavailable."""
    now = time.time() if now is None else now
    period = int(now // 60)
    day = int(now // 86400)
    digest = sha256(str(ip).encode()).hexdigest()[:24]
    # Bound provider expenditure even for requests from many IPs.
    counters = [(f"minute:{period}:{digest}", 5), (f"day:{day}:{digest}", 30), (f"global:{day}", 120)]
    if production:
        if collection is None:
            raise QuotaUnavailable
        try:
            for name, limit in counters:
                _reserve_counter(collection, name, limit)
        except RateLimitError:
            raise
        except Exception:
            raise QuotaUnavailable from None
        return
    with _local_lock:
        # Development only; this is not a distributed production limit.
        if len(_local_counts) > 10000:
            _local_counts.clear()
        for name, limit in counters:
            if _local_counts.get(name, 0) >= limit:
                raise RateLimitError
        for name, _ in counters:
            _local_counts[name] = _local_counts.get(name, 0) + 1

def _post(url, headers, body, timeout):
    req = urllib.request.Request(url, data=json.dumps(body).encode(), headers={"Content-Type": "application/json", **headers}, method="POST")
    with OPENER.open(req, timeout=timeout) as res:
        data = res.read(256 * 1024 + 1)
        if len(data) > 256 * 1024:
            raise ProviderUnavailable
        return json.loads(data)

def call_provider(provider, prompt, config, timeout):
    key, model = config
    if provider == "gemini":
        data = _post(
            "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent",
            {"x-goog-api-key": key}, {"contents": [{"parts": [{"text": prompt}]}],
            "systemInstruction": {"parts": [{"text": SYSTEM}]},
            "generationConfig": {"maxOutputTokens": MAX_TOKENS}}, timeout,
        )
        parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
        content = "".join(p.get("text", "") for p in parts if not p.get("thought"))
        actual_model = data.get("modelVersion", model)
    else:
        url = "https://api.openai.com/v1/chat/completions" if provider == "openai" else "https://router.huggingface.co/v1/chat/completions"
        body = {"model": model, "messages": [{"role": "system", "content": SYSTEM}, {"role": "user", "content": prompt}]}
        if provider == "openai":
            body["max_completion_tokens"] = MAX_TOKENS
            if model.startswith("gpt-5"):
                body["reasoning_effort"] = "minimal"
        else:
            body["max_tokens"] = MAX_TOKENS
        data = _post(url, {"Authorization": "Bearer " + key}, body, timeout)
        content = data.get("choices", [{}])[0].get("message", {}).get("content", "")
        actual_model = data.get("model", model)
    if not isinstance(content, str) or not content.strip():
        raise ProviderUnavailable
    if not isinstance(actual_model, str) or not re.fullmatch(r"[A-Za-z0-9_.:/-]{1,160}", actual_model):
        actual_model = model
    return content.strip(), actual_model

def generate(prompt, preferred):
    deadline = time.monotonic() + 24
    for provider in ORDER[preferred]:
        config = get_provider_config(provider)
        remaining = deadline - time.monotonic()
        if config is None or remaining < 1:
            continue
        try:
            content, model = call_provider(provider, prompt, config, min(8, remaining))
            return {"content": content, "provider": provider, "model": model, "fallback": provider != preferred}
        except Exception:
            # Provider errors can include sensitive credentials, user text or headers.
            # Do not log raw exceptions or pass them to the client.
            continue
    raise ProviderUnavailable
