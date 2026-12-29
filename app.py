import sqlite3
import json
import os
from urllib.parse import quote, unquote
try:
    from pymongo import MongoClient
    from pymongo.errors import InvalidURI
except ImportError:
    MongoClient = None

from flask import Flask, request, jsonify
from flask_cors import CORS
from analysis import analyze_content
from generation import (ALIASES, ORDER, MAX_PROMPT, RateLimitError, QuotaUnavailable, ProviderUnavailable, generate, reserve_generation, get_provider_config)

app = Flask(__name__)
CORS(app)

DB_FILE = "/tmp/database.sqlite" if os.environ.get('VERCEL') else "database.sqlite"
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

if not MONGO_CONFIGURED:
    def init_db():
        conn = sqlite3.connect(DB_FILE)
        cursor = conn.cursor()
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS user_data (
                user_id TEXT,
                key TEXT,
                value TEXT,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (user_id, key)
            )
        ''')
        conn.commit()
        conn.close()

    init_db()

@app.route("/api/generate", methods=["POST"])
def generate_content():
    # Same-origin browser requests only; this is an additional barrier, not authentication.
    origin = request.headers.get("Origin")
    allowed_origins = {request.host_url.rstrip("/"), "https://content-creation-lac.vercel.app"}
    if not os.environ.get("VERCEL"):
        allowed_origins.update({"http://localhost:5173", "http://127.0.0.1:5173"})
    if origin and origin not in allowed_origins:
        return jsonify({"error": "Request origin not allowed."}), 403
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
    production = bool(os.environ.get("VERCEL"))
    # Vercel supplies this trusted address header; never trust arbitrary client X-Forwarded-For.
    ip = (request.headers.get("x-vercel-forwarded-for", "").split(",")[0].strip() if production else request.remote_addr) or "unknown"
    quota = mongo_db["ai_generation_quota"] if USE_MONGO else None
    try:
        reserve_generation(quota, ip, production)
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

@app.route("/api/db/save", methods=["POST"])
def save_data():
    if MONGO_CONFIGURED and not USE_MONGO:
        return jsonify({"error": "Database configuration unavailable"}), 503
    data = request.json
    user_id = data.get("user_id")
    key = data.get("key")
    value = data.get("value")
    
    if not user_id or not key:
        return jsonify({"error": "Missing user_id or key"}), 400
        
    if isinstance(value, (dict, list)):
        value_str = json.dumps(value)
    else:
        value_str = str(value)
        
    if USE_MONGO:
        mongo_collection.update_one(
            {"user_id": user_id, "key": key},
            {"$set": {"value": value_str}},
            upsert=True
        )
    else:
        conn = sqlite3.connect(DB_FILE)
        cursor = conn.cursor()
        cursor.execute('''
            INSERT INTO user_data (user_id, key, value)
            VALUES (?, ?, ?)
            ON CONFLICT(user_id, key) DO UPDATE SET
            value = excluded.value,
            updated_at = CURRENT_TIMESTAMP
        ''', (user_id, key, value_str))
        conn.commit()
        conn.close()
    
    return jsonify({"success": True, "message": "Data saved to database"})

@app.route("/api/db/load", methods=["GET"])
def load_data():
    if MONGO_CONFIGURED and not USE_MONGO:
        return jsonify({"error": "Database configuration unavailable"}), 503
    user_id = request.args.get("user_id")
    
    if not user_id:
        return jsonify({"error": "Missing user_id"}), 400
        
    if USE_MONGO:
        cursor = mongo_collection.find({"user_id": user_id})
        rows = [(doc["key"], doc["value"]) for doc in cursor]
    else:
        conn = sqlite3.connect(DB_FILE)
        cursor = conn.cursor()
        cursor.execute("SELECT key, value FROM user_data WHERE user_id = ?", (user_id,))
        rows = cursor.fetchall()
        conn.close()
    
    result = {}
    for key, value in rows:
        try:
            result[key] = json.loads(value)
        except json.JSONDecodeError:
            result[key] = value
            
    return jsonify({"success": True, "data": result})

if __name__ == "__main__":
    app.run(port=5000, debug=True)
