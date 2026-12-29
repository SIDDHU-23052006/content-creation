import os
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from auth_storage import AuthStore, COOKIE
import app as application


class AuthTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = str(Path(temp.name) / "test.sqlite")
        self.store = AuthStore(database_path=self.path)
        self.store.initialize()
        mock = patch.multiple(application, STORE=self.store, STORE_INITIALIZED=True,
                              MONGO_CONFIGURED=False, USE_MONGO=False)
        mock.start()
        self.addCleanup(mock.stop)
        self.client = application.app.test_client()

    def signup(self, client=None, email="first@example.com"):
        return (client or self.client).post("/api/auth/signup", json={
            "username": "Test User", "email": email, "password": "sufficient-pass"})

    def save(self, data, client=None):
        return (client or self.client).post("/api/db/save", json=data)

    def login(self, email="first@example.com", password="sufficient-pass"):
        return self.client.post("/api/auth/login", json={"email": email, "password": password})

    def test_signup_cookie_hash_login_logout_and_expiry(self):
        response = self.signup()
        self.assertEqual(response.status_code, 201)
        self.assertIn("HttpOnly", response.headers["Set-Cookie"])
        self.assertIn("SameSite=Lax", response.headers["Set-Cookie"])
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        self.assertEqual(set(response.json["user"]), {"id","username","email"})
        user = response.json["user"]
        self.assertNotEqual(user["id"], user["email"])
        self.assertTrue(self.store.account(user["email"])["password_hash"].startswith("scrypt:"))
        raw = self.client.get_cookie(COOKIE).value
        with sqlite3.connect(self.path) as conn:
            saved = conn.execute("SELECT token_hash FROM auth_sessions_v1").fetchone()[0]
        self.assertNotEqual(raw, saved)
        self.assertEqual(self.client.get("/api/auth/me").json["user"], user)
        self.assertEqual(self.client.post("/api/auth/logout").status_code, 200)
        self.assertIsNone(self.store.session_account(raw))
        self.assertEqual(self.client.get("/api/auth/me").status_code, 401)
        self.assertEqual(self.login(password="incorrect-password").status_code, 401)
        self.assertEqual(self.login(email="FIRST@example.com").status_code, 200)
        with sqlite3.connect(self.path) as conn:
            conn.execute("UPDATE auth_sessions_v1 SET expires=0")
        self.assertEqual(self.client.get("/api/auth/me").status_code, 401)

    def test_private_cross_user_and_cas_tombstone(self):
        self.assertEqual(self.client.get("/api/db/load").status_code,401)
        self.assertEqual(self.save({"key":"theme","value":"dark","expected_revision":0}).status_code,401)
        a = self.signup().json["user"]
        other = application.app.test_client()
        b = self.signup(other, "second@example.com").json["user"]
        initial = self.save({"key":"creator_chat_history","value":[{"content":"private"}],"expected_revision":0})
        self.assertEqual(initial.json["revision"],1)
        # Supplied ID never grants access to the other account.
        self.assertEqual(other.get("/api/db/load?user_id="+a["id"]).json["data"],{})
        self.assertEqual(self.save({"user_id":a["id"],"key":"creator_chat_history","value":["other"],"expected_revision":0},other).status_code,200)
        self.assertEqual(self.client.get("/api/db/load?user_id="+b["id"]).json["data"]["creator_chat_history"],[{"content":"private"}])
        self.assertEqual(self.save({"key":"creator_chat_history","value":[],"expected_revision":0}).status_code,409)
        self.assertEqual(self.save({"key":"creator_chat_history","value":None,"expected_revision":1}).json["revision"],2)
        loaded = self.client.get("/api/db/load").json
        self.assertIsNone(loaded["data"]["creator_chat_history"])
        self.assertEqual(loaded["revisions"]["creator_chat_history"],2)
        self.assertEqual(self.save({"key":"creator_chat_history","value":[],"expected_revision":1}).status_code,409)
        self.assertEqual(self.save({"key":"user_templates","value":[],"expected_revision":0}).status_code,200)

    def test_legacy_records_untouched(self):
        with sqlite3.connect(self.path) as conn:
            conn.execute("CREATE TABLE user_data (user_id TEXT,key TEXT,value TEXT)")
            conn.execute("INSERT INTO user_data VALUES (?,?,?)",("first@example.com","creator_chat_history","private legacy"))
        self.signup()
        self.assertEqual(self.client.get("/api/db/load").json["data"],{})
        with sqlite3.connect(self.path) as conn:
            self.assertEqual(conn.execute("SELECT value FROM user_data").fetchone()[0],"private legacy")

    def test_input_csrf_and_rate_limits(self):
        self.assertEqual(self.client.post("/api/auth/signup",json={"email":"bad","password":"short"}).status_code,400)
        self.assertEqual(self.client.post("/api/auth/signup",json={"username":"a","email":"u@example.com","password":"some-password"},headers={"Origin":"https://foreign.invalid"}).status_code,403)
        self.assertEqual(self.signup().status_code,201)
        self.assertEqual(self.signup().status_code,409)
        self.assertEqual(self.save({"key":"user","value":{},"expected_revision":0}).status_code,400)
        self.assertEqual(self.save({"key":"theme","value":"dark"}).status_code,400)
        self.assertEqual(self.save({"key":"theme","value":"dark","expected_revision":True}).status_code,400)
        for _ in range(8):
            self.assertEqual(self.login(password="invalidrrrr").status_code,401)
        self.assertEqual(self.login(password="invalidrrrr").status_code,429)

    def test_production_fail_closed_and_status(self):
        with patch.dict(os.environ,{"VERCEL":"1","OPENAI_API_KEY":"fake"},clear=True):
            self.assertEqual(self.signup().status_code,503)
            self.assertEqual(self.client.post("/api/generate",json={"prompt":"test"}).status_code,503)
            status=self.client.get("/api/generation-status").json
            self.assertFalse(status["ready"])
            self.assertTrue(status["providers"]["openai"]["configured"])
        with patch.dict(os.environ,{},clear=True):
            self.assertFalse(self.client.get("/api/generation-status").json["ready"])
            self.assertEqual(self.client.post("/api/generate",json={"prompt":"test"}).status_code,401)
        with patch.dict(os.environ,{"OPENAI_API_KEY":"fake"},clear=True):
            self.assertTrue(self.client.get("/api/generation-status").json["ready"])
