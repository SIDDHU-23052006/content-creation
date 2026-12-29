import os
import unittest
import tempfile
from pathlib import Path
from auth_storage import AuthStore
from unittest.mock import patch
import generation
import app as application

class GenerationTests(unittest.TestCase):
    def setUp(self):
        generation._local_counts.clear()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        store = AuthStore(database_path=str(Path(self.tmp.name) / "test.sqlite"))
        store.initialize()
        self.patch = patch.multiple(application, STORE=store, STORE_INITIALIZED=True,
                                    MONGO_CONFIGURED=False, USE_MONGO=False)
        self.patch.start()
        self.addCleanup(self.patch.stop)
        self.client = application.app.test_client()
        res = self.client.post("/api/auth/signup", json={"username":"Test","email":"test@example.com","password":"example8password"})
        self.assertEqual(res.status_code, 201)

    def test_rejects_bad_requests_and_origins(self):
        self.assertEqual(self.client.post("/api/generate", json={"model": "bad", "prompt": "x"}).status_code, 400)
        self.assertEqual(self.client.post("/api/generate", json={"prompt": "x"*16001}).status_code, 400)
        self.assertEqual(self.client.post("/api/generate", json={"prompt": "x"}, headers={"Origin":"https://example.invalid"}).status_code, 403)

    def test_no_key_is_clear_failure(self):
        with patch.dict(os.environ, {}, clear=True):
            self.assertEqual(self.client.post("/api/generate", json={"prompt":"x"}).status_code, 503)

    def test_generation_route_and_metadata(self):
        with patch.dict(os.environ, {"OPENAI_API_KEY":"fake"}, clear=True), patch.object(application, "generate", return_value={"content":"Hello", "provider":"openai","model":"gpt-5-mini","fallback":False}) as mocked:
            response = self.client.post("/api/generate", json={"prompt":"Write a hello", "model":"openai"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["provider"], "openai")
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        mocked.assert_called_once_with("Write a hello", "openai")

    def test_failover_is_reported(self):
        def call(provider, prompt, config, timeout):
            if provider == "mistral":
                raise ValueError("fake upstream error")
            return "Mock generated text", "gpt-5-mini"
        with patch.dict(os.environ, {"HF_TOKEN":"fake","OPENAI_API_KEY":"fake"}, clear=True), patch.object(generation, "call_provider", side_effect=call):
            data = generation.generate("test", "mistral")
        self.assertTrue(data["fallback"])
        self.assertEqual(data["provider"], "openai")

    def test_all_failed_does_not_return_provider_errors(self):
        with patch.dict(os.environ, {"OPENAI_API_KEY":"fake"}, clear=True), patch.object(generation, "call_provider", side_effect=RuntimeError("secret")):
            with self.assertRaises(generation.ProviderUnavailable):
                generation.generate("test","openai")

    def test_production_requires_durable_quota(self):
        with self.assertRaises(generation.QuotaUnavailable):
            generation.reserve_generation(None, "demo", True)

    def test_local_rate_limit(self):
        for _ in range(5):
            generation.reserve_generation(None, "demo", False, now=1000)
        with self.assertRaises(generation.RateLimitError):
            generation.reserve_generation(None, "demo", False, now=1000)

    def test_production_uses_atomic_counters(self):
        class FakeCollection:
            def __init__(self): self.counts = {}
            def find_one_and_update(self, query, change, **opts):
                self.counts[query["_id"]] = self.counts.get(query["_id"],0) + 1
                return {"count": self.counts[query["_id"]]}
        collection = FakeCollection()
        for _ in range(5):
            generation.reserve_generation(collection, "demo", True, now=1000)
        with self.assertRaises(generation.RateLimitError):
            generation.reserve_generation(collection, "demo", True, now=1000)

    def test_mongo_credentials_are_escaped(self):
        raw = "mongodb://demo:password@with#characters@example.invalid:27017/demo"
        expected = "mongodb://demo:password%40with%23characters@example.invalid:27017/demo"
        self.assertEqual(application.normalize_mongo_uri(raw), expected)
        self.assertEqual(application.normalize_mongo_uri(expected), expected)

    def test_provider_payloads(self):
        demo = {"choices":[{"message":{"content":"Hello"}}],"model":"gpt-5-mini"}
        with patch.object(generation,"_post",return_value=demo) as call:
            self.assertEqual(generation.call_provider("openai","Hi",("fake","gpt-5-mini"),8),("Hello","gpt-5-mini"))
            self.assertEqual(call.call_args.args[2]["max_completion_tokens"], 1500)
        gemini = {"candidates":[{"content":{"parts":[{"text":"hidden thought","thought":True},{"text":"Hello"}]}}],"modelVersion":"gemini-3.5-flash-lite"}
        with patch.object(generation,"_post",return_value=gemini) as call:
            self.assertEqual(generation.call_provider("gemini","Hi",("fake","gemini-3.5-flash-lite"),8),("Hello","gemini-3.5-flash-lite"))
            self.assertNotIn("key=",call.call_args.args[0])
        with patch.object(generation,"_post",return_value={"choices":[{"message":{"content":"Hello"}}]}) as call:
            self.assertEqual(generation.call_provider("mistral","Hi",("fake","mistralai/NemoChonk-Nano-95B-A7B-Preview"),8)[0],"Hello")
            self.assertEqual(call.call_args.args[0], "https://router.huggingface.co/v1/chat/completions")

if __name__ == "__main__":
    unittest.main()
