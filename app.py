import json
import os
import re
from functools import wraps
from urllib.parse import quote, unquote
try:
    from pymongo import MongoClient
    from pymongo.errors import InvalidURI
except ImportError:
    MongoClient = None

from flask import Flask, request, jsonify, g
from auth_storage import (AuthStore, AuthRateLimit, DuplicateAccount, RevisionConflict, COOKIE, SESSION_SECONDS, password_matches, password_hash)
from analysis import analyze_content
from generation import (ALIASES, ORDER, MAX_PROMPT, RateLimitError, QuotaUnavailable, ProviderUnavailable, generate, reserve_generation, get_provider_config)

app = Flask(__name__)

DB_FILE = os.environ.get("INFO_CREATOR_DEV_DB", "private-dev.sqlite")
MONGO_URI = os.environ.get("MONGODB_URI")
MONGO_CONFIGURED = bool(MONGO_URI)
USE_MONGO = False

def normalize_mongo_uri(uri):
    """Escape raw userinfo on malformed Mongo connection strings, without logging it."""
    scheme, sep, rest = uri.partition("://")
    userinfo, at, host = rest.rpartition("@")
    user, colon, password = userinfo.partition(":")
    if not (sep and scheme in {"mongodb", "mongodb+srv"} and at and colon and host):
        return uri
    return f"{scheme}://{quote(unquote(user), safe='')}:{quote(unquote(password), safe='')}@{host}"

if MONGO_CONFIGURED and MongoClient:
    try:
        opts = dict(serverSelectionTimeoutMS=3000, connectTimeoutMS=3000, socketTimeoutMS=5000)
        try:
            mongo_client = MongoClient(MONGO_URI, **opts)
        except InvalidURI:
            mongo_client = MongoClient(normalize_mongo_uri(MONGO_URI), **opts)
        mongo_db = mongo_client.get_default_database(default=os.environ.get("MONGODB_DB_NAME", "info_creator"))
        mongo_collection = mongo_db["user_data"]
        USE_MONGO = True
    except Exception:
        # Keep analysis and the app available, but do not silently switch configured
        # production data or generation quotas to ephemeral storage.
        app.logger.warning("MongoDB configuration unavailable; persistence and generation paused")

STORE = None
STORE_INITIALIZED = False

def production():
    return bool(os.environ.get("VERCEL") or os.environ.get("FLASK_ENV") == "production")

def auth_store():
    global STORE, STORE_INITIALIZED
    # Even if Vercel's ephemeral filesystem is writable, never use it for accounts.
    if (MONGO_CONFIGURED or production()) and not USE_MONGO:
        raise RuntimeError("Authentication database unavailable")
    if STORE is None:
        STORE = AuthStore(mongo=mongo_db) if USE_MONGO else AuthStore(database_path=DB_FILE)
    if not STORE_INITIALIZED:
        STORE.initialize()
        STORE_INITIALIZED = True
    return STORE

def unavailable():
    return jsonify({"error": "Account service temporarily unavailable. Please try again later."}), 503

def client_ip():
    return ((request.headers.get("x-vercel-forwarded-for", "").split(",")[0].strip()
             if os.environ.get("VERCEL") else request.remote_addr) or "unknown")

@app.before_request
def guard_api():
    if not request.path.startswith("/api/"):
        return None
    if request.method in {"POST", "PUT", "PATCH", "DELETE"}:
        origin = request.headers.get("Origin")
        allowed = {request.host_url.rstrip("/")}
        # Dev uses Vite proxy; production Vercel supplies a HTTPS origin.
        if os.environ.get("VERCEL"):
            allowed.add("https://" + request.host)
        if not production():
            allowed.update({"http://localhost:5173", "http://127.0.0.1:5173"})
        if origin and origin not in allowed:
            return jsonify({"error": "Request origin not allowed."}), 403
        if request.headers.get("Sec-Fetch-Site") == "cross-site":
            return jsonify({"error": "Request origin not allowed."}), 403

@app.after_request
def no_cache_private(response):
    if request.path.startswith(("/api/auth/", "/api/db/", "/api/generation-status")):
        response.headers["Cache-Control"] = "no-store"
    return response

def authenticated(func):
    @wraps(func)
    def wrapped(*args, **kwargs):
        try:
            store = auth_store()
            token = request.cookies.get(COOKIE)
            account = store.session_account(token)
        except Exception:
            return unavailable()
        if account is None:
            return jsonify({"error": "Please sign in first."}), 401
        g.account = account
        g.auth_store = store
        return func(*args, **kwargs)
    return wrapped

def user_response(account):
    return {key: account[key] for key in ("id", "username", "email")}

def auth_fields(signup):
    if not request.is_json:
        return None, (jsonify({"error": "JSON request required."}), 415)
    if request.content_length is None or request.content_length > 4096:
        return None, (jsonify({"error": "Request too large."}), 413)
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return None, (jsonify({"error": "Invalid account details."}), 400)
    email, password = data.get("email"), data.get("password")
    if not isinstance(email, str) or not isinstance(password, str):
        return None, (jsonify({"error": "Valid email and password required."}), 400)
    email = email.strip().lower()
    if len(email) > 254 or not re.fullmatch(r"[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+", email):
        return None, (jsonify({"error": "Enter a valid email address."}), 400)
    if not 8 <= len(password) <= 128 or len(password.encode("utf-8")) > 512:
        return None, (jsonify({"error": "Password must contain 8 to 128 characters."}), 400)
    username = data.get("username")
    if signup:
        if not isinstance(username, str) or not 1 <= len(username.strip()) <= 80:
            return None, (jsonify({"error": "Enter a display name (1 to 80 characters)."}), 400)
        username = username.strip()
        if any(ord(c) < 32 or ord(c) == 127 for c in username):
            return None, (jsonify({"error": "Enter a valid display name."}), 400)
    return (email, password, username), None

# Fixed non-account hash equalizes the cost of missing-account login attempts.
DUMMY_PASSWORD_HASH = password_hash("dummy-not-a-real-password")

def auth_action(signup=False):
    fields, error = auth_fields(signup)
    if error:
        return error
    email, password, username = fields
    try:
        store = auth_store()
        store.reserve_attempt(client_ip(), email)
        if signup:
            account = store.create_account(username, email, password)
        else:
            account = store.account(email)
            valid = password_matches(account["password_hash"] if account else DUMMY_PASSWORD_HASH, password)
            if not valid or account is None:
                return jsonify({"error": "Invalid email or password."}), 401
        old_token = request.cookies.get(COOKIE)
        store.delete_session(old_token)
        token = store.create_session(account["id"])
    except DuplicateAccount:
        return jsonify({"error": "Unable to create account. Try signing in or using another email."}), 409
    except AuthRateLimit:
        return jsonify({"error": "Too many attempts. Please try again in 15 minutes."}), 429
    except Exception:
        return unavailable()
    response = jsonify({"user": user_response(account)})
    response.set_cookie(COOKIE, token, max_age=SESSION_SECONDS, httponly=True,
                        secure=production(), samesite="Lax", path="/")
    return response, (201 if signup else 200)

@app.post("/api/auth/signup")
def signup():
    return auth_action(signup=True)

@app.post("/api/auth/login")
def login():
    return auth_action()

@app.get("/api/auth/me")
@authenticated
def me():
    return jsonify({"user": user_response(g.account)})

@app.post("/api/auth/logout")
def logout():
    token = request.cookies.get(COOKIE)
    try:
        if token:
            auth_store().delete_session(token)
    except Exception:
        return unavailable()
    response = jsonify({"success": True})
    response.delete_cookie(COOKIE, httponly=True, secure=production(), samesite="Lax", path="/")
    return response

@app.get("/api/generation-status")
def generation_status():
    providers = {name: {"configured": bool(get_provider_config(name))} for name in ORDER}
    any_provider = any(p["configured"] for p in providers.values())
    try:
        auth_store()
        if USE_MONGO:
            mongo_db.command("ping")
        storage_ready = True
    except Exception:
        storage_ready = False
    ready = any_provider and storage_ready
    reason = ("No AI provider is configured." if not any_provider else
              "Account or usage storage is unavailable." if not storage_ready else
              "AI generation is configured. Sign in to generate content.")
    return jsonify({"providers": providers, "ready": ready, "reason": reason})

@app.route("/api/generate", methods=["POST"])
@authenticated
def generate_content():
    if not request.is_json:
        return jsonify({"error": "JSON request required."}), 415
    if request.content_length is None or request.content_length > 70000:
        return jsonify({"error": "Request too large."}), 413
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or not isinstance(data.get("prompt"), str):
        return jsonify({"error": "Enter a valid prompt."}), 400
    prompt = data["prompt"].strip()
    preferred = data.get("model", "openai")
    if not isinstance(preferred, str):
        return jsonify({"error": "Unknown model."}), 400
    preferred = ALIASES.get(preferred, preferred)
    if preferred not in ORDER or not 1 <= len(prompt) <= MAX_PROMPT:
        return jsonify({"error": "Select a supported model and enter a prompt of up to 16,000 characters."}), 400
    if not any(get_provider_config(name) for name in ORDER):
        return jsonify({"error": "AI generation is not configured yet."}), 503
    is_production = production()
    # Vercel supplies this trusted address header; never trust arbitrary client X-Forwarded-For.
    ip = (request.headers.get("x-vercel-forwarded-for", "").split(",")[0].strip() if is_production else request.remote_addr) or "unknown"
    quota = mongo_db["ai_generation_quota"] if USE_MONGO else None
    try:
        reserve_generation(quota, ip, is_production)
        result = generate(prompt, preferred)
    except RateLimitError:
        return jsonify({"error": "Generation limit reached. Please try again later."}), 429
    except QuotaUnavailable:
        return jsonify({"error": "AI generation is temporarily paused until its usage limits are available."}), 503
    except ProviderUnavailable:
        return jsonify({"error": "No AI provider is available right now. Please try again later."}), 503
    response = jsonify(result)
    response.headers["Cache-Control"] = "no-store"
    return response


@app.route("/api/analyze", methods=["POST"])
def analyze():
    data = request.json
    text = data.get("text", "")
    if not text:
        return jsonify({"error": "No text provided"}), 400

    return jsonify(analyze_content(text))

SYNC_KEYS = {"creator_chat_history", "userProfile", "ai_feedback", "template_library", "user_templates", "creator-usage", "theme", "advancedMode"}
def sync_key_allowed(key):
    return isinstance(key, str) and (key in SYNC_KEYS or bool(re.fullmatch(r"ai_usage_\d{4}", key)))

@app.post("/api/db/save")
@authenticated
def save_data():
    if not request.is_json:
        return jsonify({"error": "JSON request required."}), 415
    if request.content_length is None or request.content_length > 2_000_000:
        return jsonify({"error": "Request too large."}), 413
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or not sync_key_allowed(data.get("key")) or "value" not in data:
        return jsonify({"error": "Unsupported key or missing value."}), 400
    rev = data.get("expected_revision")
    if type(rev) is not int or not 0 <= rev < 2**53-1:
        return jsonify({"error": "A valid expected_revision is required."}), 400
    # Never inspect or honour a caller-supplied user_id, even if it matches another account.
    try:
        revision = g.auth_store.save(g.account["id"], data["key"], data["value"], rev)
    except RevisionConflict:
        return jsonify({"error": "Cloud data changed. Refresh before retrying.", "conflict": True}), 409
    except Exception:
        return unavailable()
    return jsonify({"success": True, "revision": revision})

@app.get("/api/db/load")
@authenticated
def load_data():
    try:
        data, revisions = g.auth_store.load(g.account["id"])
        data = {key: value for key, value in data.items() if sync_key_allowed(key)}
        revisions = {key: value for key, value in revisions.items() if sync_key_allowed(key)}
    except Exception:
        return unavailable()
    return jsonify({"success": True, "data": data, "revisions": revisions})

if __name__ == "__main__":
    app.run(port=5000, debug=True)
