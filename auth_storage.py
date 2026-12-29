"""Private account and session persistence. Legacy email-keyed data stays untouched."""
import hashlib
import json
import secrets
import sqlite3
import time
from contextlib import closing
from datetime import datetime, timezone

from werkzeug.security import check_password_hash, generate_password_hash

SESSION_SECONDS = 7 * 24 * 60 * 60
COOKIE = "info_creator_session"


class DuplicateAccount(Exception):
    pass


class AuthRateLimit(Exception):
    pass


class RevisionConflict(Exception):
    pass


def token_hash(value):
    return hashlib.sha256(value.encode()).hexdigest()


def password_hash(value):
    return generate_password_hash(value, method="scrypt")


def password_matches(encoded, value):
    try:
        return check_password_hash(encoded, value)
    except (ValueError, TypeError):
        return False


class AuthStore:
    def __init__(self, database_path=None, mongo=None):
        self.path = database_path
        self.mongo = mongo
        if not self.path and self.mongo is None:
            raise RuntimeError("Persistent database unavailable")

    def connect(self):
        return sqlite3.connect(self.path, timeout=10)

    def initialize(self):
        if self.mongo is not None:
            # Unique IDs enforced by Mongo's automatic _id index.
            self.mongo["auth_sessions_v1"].create_index("expiryDate", expireAfterSeconds=0)
            self.mongo["auth_rate_v1"].create_index("expiryDate", expireAfterSeconds=0)
            self.mongo["auth_accounts_v1"].create_index("id", unique=True)
            return
        with closing(self.connect()) as conn, conn:
            conn.executescript("""
                CREATE TABLE IF NOT EXISTS auth_accounts_v1 (
                    email TEXT PRIMARY KEY, id TEXT UNIQUE NOT NULL, username TEXT NOT NULL,
                    password_hash TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS auth_sessions_v1 (
                    token_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL, expires INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS auth_rate_v1 (
                    counter TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS private_user_data_v1 (
                    account_id TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL,
                    revision INTEGER NOT NULL, PRIMARY KEY (account_id, key)
                );
            """)

    def account(self, email):
        if self.mongo is not None:
            return self.mongo["auth_accounts_v1"].find_one({"_id": email})
        with closing(self.connect()) as conn:
            conn.row_factory = sqlite3.Row
            row = conn.execute("SELECT * FROM auth_accounts_v1 WHERE email=?", (email,)).fetchone()
            return dict(row) if row else None

    def create_account(self, username, email, password):
        data = {"id": secrets.token_hex(24), "email": email, "username": username, "password_hash": password_hash(password)}
        if self.mongo is not None:
            from pymongo.errors import DuplicateKeyError
            try:
                self.mongo["auth_accounts_v1"].insert_one({"_id": email, **data})
            except DuplicateKeyError:
                raise DuplicateAccount from None
        else:
            try:
                with closing(self.connect()) as conn, conn:
                    conn.execute("INSERT INTO auth_accounts_v1 (email,id,username,password_hash) VALUES (?,?,?,?)",
                                 (data["email"], data["id"], data["username"], data["password_hash"]))
            except sqlite3.IntegrityError:
                raise DuplicateAccount from None
        return data

    def create_session(self, account_id):
        token = secrets.token_urlsafe(32)
        digest, expires = token_hash(token), int(time.time()) + SESSION_SECONDS
        if self.mongo is not None:
            self.mongo["auth_sessions_v1"].insert_one({"_id": digest, "account_id": account_id,
                "expires": expires, "expiryDate": datetime.fromtimestamp(expires, timezone.utc)})
        else:
            with closing(self.connect()) as conn, conn:
                conn.execute("DELETE FROM auth_sessions_v1 WHERE expires <= ?", (int(time.time()),))
                conn.execute("INSERT INTO auth_sessions_v1 VALUES (?,?,?)", (digest, account_id, expires))
        return token

    def session_account(self, token):
        if not token or len(token) > 128:
            return None
        digest = token_hash(token)
        now = int(time.time())
        if self.mongo is not None:
            session = self.mongo["auth_sessions_v1"].find_one({"_id": digest, "expires": {"$gt": now}})
            return self.mongo["auth_accounts_v1"].find_one({"id": session["account_id"]}) if session else None
        with closing(self.connect()) as conn:
            conn.row_factory = sqlite3.Row
            account = conn.execute("""SELECT a.* FROM auth_accounts_v1 a JOIN auth_sessions_v1 s
                ON a.id=s.account_id WHERE s.token_hash=? AND s.expires > ?""", (digest, now)).fetchone()
            return dict(account) if account else None

    def delete_session(self, token):
        if not token or len(token) > 128:
            return
        digest = token_hash(token)
        if self.mongo is not None:
            self.mongo["auth_sessions_v1"].delete_one({"_id": digest})
        else:
            with closing(self.connect()) as conn, conn:
                conn.execute("DELETE FROM auth_sessions_v1 WHERE token_hash=?", (digest,))

    def reserve_attempt(self, ip, email):
        # Persistent atomic counters on both supported data stores, no per-worker bypass.
        now = int(time.time())
        period = now // 900
        expires = (period + 1) * 900
        counters = [(f"ip:{period}:{token_hash(ip)}", 40),
                    (f"email:{period}:{token_hash(email)}", 10)]
        if self.mongo is not None:
            from pymongo import ReturnDocument
            for counter, limit in counters:
                doc = self.mongo["auth_rate_v1"].find_one_and_update({"_id": counter},
                    {"$inc": {"count": 1}, "$setOnInsert": {
                        "expiryDate": datetime.fromtimestamp(expires, timezone.utc)}},
                    upsert=True, return_document=ReturnDocument.AFTER)
                if doc["count"] > limit:
                    raise AuthRateLimit
        else:
            with closing(self.connect()) as conn, conn:
                conn.execute("DELETE FROM auth_rate_v1 WHERE expires <= ?", (now,))
                for counter, limit in counters:
                    conn.execute("""INSERT INTO auth_rate_v1 VALUES (?,1,?)
                        ON CONFLICT(counter) DO UPDATE SET count=count+1""", (counter, expires))
                    count = conn.execute("SELECT count FROM auth_rate_v1 WHERE counter=?", (counter,)).fetchone()[0]
                    if count > limit:
                        # Persist the increment before reporting the limit.
                        conn.commit()
                        raise AuthRateLimit

    def save(self, account_id, key, value, expected_revision):
        value_str = json.dumps(value, ensure_ascii=False)
        revision = expected_revision + 1
        if self.mongo is not None:
            from pymongo.errors import DuplicateKeyError
            try:
                result = self.mongo["private_user_data_v1"].update_one(
                    {"_id": account_id + ":" + key, "revision": expected_revision},
                    {"$set": {"account_id": account_id, "key": key, "value": value_str, "revision": revision}},
                    upsert=expected_revision == 0)
            except DuplicateKeyError:
                raise RevisionConflict from None
            if not result.matched_count and result.upserted_id is None:
                raise RevisionConflict
        else:
            with closing(self.connect()) as conn, conn:
                if expected_revision == 0:
                    try:
                        conn.execute("INSERT INTO private_user_data_v1 VALUES (?,?,?,?)",
                                     (account_id,key,value_str,revision))
                    except sqlite3.IntegrityError:
                        raise RevisionConflict from None
                else:
                    result = conn.execute("""UPDATE private_user_data_v1 SET value=?,revision=?
                        WHERE account_id=? AND key=? AND revision=?""",
                        (value_str,revision,account_id,key,expected_revision))
                    if result.rowcount != 1:
                        raise RevisionConflict
        return revision

    def load(self, account_id):
        if self.mongo is not None:
            rows = [(doc["key"], doc["value"], doc["revision"]) for doc in
                    self.mongo["private_user_data_v1"].find({"account_id": account_id})]
        else:
            with closing(self.connect()) as conn:
                rows = conn.execute("SELECT key,value,revision FROM private_user_data_v1 WHERE account_id=?", (account_id,)).fetchall()
        return ({key: json.loads(value) for key,value,revision in rows},
                {key: revision for key,value,revision in rows})
