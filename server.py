import argparse
import asyncio
import base64
import hashlib
import hmac
import json
import os
import secrets
import signal
import sqlite3
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path

from aiohttp import web

import agent


ACCESS_TOKEN_DURATION_DAYS = 14
JWT_ISSUER = "always-on-memory-agent"
MEMORY_BACKEND_KEY = web.AppKey("memory_backend", object)
AUTH_STORE_KEY = web.AppKey("auth_store", object)


@dataclass(frozen=True)
class AuthUser:
    user_id: str
    email: str


def utcnow():
    return datetime.now(timezone.utc)


def isoformat(dt: datetime):
    return dt.isoformat()


def hash_token(raw_token: str):
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def base64url_encode(data: bytes):
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def base64url_decode(value: str):
    padding = "=" * (-len(value) % 4)
    return base64.urlsafe_b64decode(f"{value}{padding}")


def generate_user_id():
    return f"user_{secrets.token_hex(8)}"


def validate_email(email: str):
    normalized = email.strip().lower()
    if "@" not in normalized or "." not in normalized.rsplit("@", 1)[-1]:
        raise ValueError("invalid email")
    return normalized


def validate_password(password: str):
    if len(password) < 8:
        raise ValueError("password must be at least 8 characters")
    return password


def generate_password_salt():
    return base64.b64encode(secrets.token_bytes(16)).decode("ascii")


def derive_password_hash(password: str, salt: str):
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt.encode("utf-8"),
        n=2**14,
        r=8,
        p=1,
    )
    return base64.b64encode(derived).decode("ascii")


def verify_password(password: str, salt: str, expected_hash: str):
    actual_hash = derive_password_hash(password, salt)
    return hmac.compare_digest(actual_hash, expected_hash)


def build_jwt(payload: dict[str, object], secret: str):
    header = {"alg": "HS256", "typ": "JWT"}
    encoded_header = base64url_encode(json.dumps(header, separators=(",", ":"), sort_keys=True).encode("utf-8"))
    encoded_payload = base64url_encode(
        json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    )
    signing_input = f"{encoded_header}.{encoded_payload}".encode("ascii")
    signature = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{encoded_header}.{encoded_payload}.{base64url_encode(signature)}"


def decode_jwt(token: str, secret: str):
    try:
        encoded_header, encoded_payload, encoded_signature = token.split(".")
    except ValueError:
        return None

    signing_input = f"{encoded_header}.{encoded_payload}".encode("ascii")
    expected_signature = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    try:
        actual_signature = base64url_decode(encoded_signature)
        header = json.loads(base64url_decode(encoded_header))
        payload = json.loads(base64url_decode(encoded_payload))
    except (ValueError, json.JSONDecodeError):
        return None

    if not hmac.compare_digest(actual_signature, expected_signature):
        return None
    if header.get("alg") != "HS256" or header.get("typ") != "JWT":
        return None
    if payload.get("iss") != JWT_ISSUER:
        return None

    expires_at = payload.get("exp")
    if not isinstance(expires_at, int):
        return None
    if datetime.fromtimestamp(expires_at, timezone.utc) <= utcnow():
        return None
    return payload


class AuthStore:
    def __init__(self, db_path: Path):
        self.db_path = db_path

    def _connect(self):
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        connection = sqlite3.connect(self.db_path)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        return connection

    def _ensure_schema_sync(self):
        with self._connect() as connection:
            connection.executescript(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id TEXT NOT NULL UNIQUE,
                    email TEXT NOT NULL UNIQUE,
                    password_salt TEXT NOT NULL,
                    password_hash TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS api_keys (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id TEXT NOT NULL,
                    name TEXT NOT NULL,
                    token_hash TEXT NOT NULL UNIQUE,
                    key_prefix TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    last_used_at TEXT,
                    revoked_at TEXT,
                    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS auth_settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );
                """
            )

    async def ensure_schema(self):
        await asyncio.to_thread(self._ensure_schema_sync)

    def _create_user_sync(self, email: str, password: str):
        normalized_email = validate_email(email)
        validate_password(password)
        password_salt = generate_password_salt()
        password_hash = derive_password_hash(password, password_salt)
        created_at = isoformat(utcnow())
        user_id = generate_user_id()

        with self._connect() as connection:
            try:
                connection.execute(
                    """
                    INSERT INTO users (user_id, email, password_salt, password_hash, created_at)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (user_id, normalized_email, password_salt, password_hash, created_at),
                )
            except sqlite3.IntegrityError as error:
                raise ValueError("email already registered") from error

        return AuthUser(user_id=user_id, email=normalized_email)

    async def create_user(self, email: str, password: str):
        return await asyncio.to_thread(self._create_user_sync, email, password)

    def _authenticate_user_sync(self, email: str, password: str):
        normalized_email = validate_email(email)
        with self._connect() as connection:
            row = connection.execute(
                "SELECT user_id, email, password_salt, password_hash FROM users WHERE email = ?",
                (normalized_email,),
            ).fetchone()
        if row is None:
            return None
        if not verify_password(password, row["password_salt"], row["password_hash"]):
            return None
        return AuthUser(user_id=row["user_id"], email=row["email"])

    async def authenticate_user(self, email: str, password: str):
        return await asyncio.to_thread(self._authenticate_user_sync, email, password)

    def _get_user_by_id_sync(self, user_id: str):
        with self._connect() as connection:
            row = connection.execute(
                """
                SELECT user_id, email
                FROM users
                WHERE user_id = ?
                """,
                (user_id,),
            ).fetchone()
            if row is None:
                return None
        return AuthUser(user_id=row["user_id"], email=row["email"])

    async def get_user_by_id(self, user_id: str):
        return await asyncio.to_thread(self._get_user_by_id_sync, user_id)

    def _get_jwt_secret_sync(self):
        configured_secret = os.getenv("JWT_SECRET", "").strip()
        if configured_secret:
            return configured_secret

        with self._connect() as connection:
            row = connection.execute(
                "SELECT value FROM auth_settings WHERE key = 'jwt_secret'"
            ).fetchone()
            if row is not None:
                return row["value"]

            generated_secret = secrets.token_urlsafe(48)
            connection.execute(
                "INSERT INTO auth_settings (key, value) VALUES ('jwt_secret', ?)",
                (generated_secret,),
            )
            return generated_secret

    async def get_jwt_secret(self):
        return await asyncio.to_thread(self._get_jwt_secret_sync)

    async def create_access_token(self, user: AuthUser):
        jwt_secret = await self.get_jwt_secret()
        issued_at = utcnow()
        expires_at = issued_at + timedelta(days=ACCESS_TOKEN_DURATION_DAYS)
        payload = {
            "sub": user.user_id,
            "email": user.email,
            "iss": JWT_ISSUER,
            "iat": int(issued_at.timestamp()),
            "exp": int(expires_at.timestamp()),
        }
        token = build_jwt(payload, jwt_secret)
        return {
            "token": token,
            "token_type": "Bearer",
            "expires_at": isoformat(expires_at),
        }

    async def get_user_by_access_token(self, token: str):
        jwt_secret = await self.get_jwt_secret()
        payload = decode_jwt(token, jwt_secret)
        if payload is None:
            return None
        user_id = payload.get("sub")
        if not isinstance(user_id, str) or not user_id.strip():
            return None
        return await self.get_user_by_id(user_id)

    def _create_api_key_sync(self, user_id: str, name: str):
        normalized_name = name.strip()
        if not normalized_name:
            raise ValueError("api key name is required")
        raw_token = f"ma_{secrets.token_urlsafe(24)}"
        created_at = isoformat(utcnow())
        key_prefix = raw_token[:12]
        with self._connect() as connection:
            cursor = connection.execute(
                """
                INSERT INTO api_keys (user_id, name, token_hash, key_prefix, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (user_id, normalized_name, hash_token(raw_token), key_prefix, created_at),
            )
        return {
            "id": cursor.lastrowid,
            "name": normalized_name,
            "prefix": key_prefix,
            "token": raw_token,
            "created_at": created_at,
        }

    async def create_api_key(self, user_id: str, name: str):
        return await asyncio.to_thread(self._create_api_key_sync, user_id, name)

    def _list_api_keys_sync(self, user_id: str):
        with self._connect() as connection:
            rows = connection.execute(
                """
                SELECT id, name, key_prefix, created_at, last_used_at
                FROM api_keys
                WHERE user_id = ? AND revoked_at IS NULL
                ORDER BY created_at DESC
                """,
                (user_id,),
            ).fetchall()
        return [
            {
                "id": row["id"],
                "name": row["name"],
                "prefix": row["key_prefix"],
                "created_at": row["created_at"],
                "last_used_at": row["last_used_at"],
            }
            for row in rows
        ]

    async def list_api_keys(self, user_id: str):
        return await asyncio.to_thread(self._list_api_keys_sync, user_id)

    def _revoke_api_key_sync(self, user_id: str, api_key_id: int):
        revoked_at = isoformat(utcnow())
        with self._connect() as connection:
            cursor = connection.execute(
                """
                UPDATE api_keys
                SET revoked_at = ?
                WHERE id = ? AND user_id = ? AND revoked_at IS NULL
                """,
                (revoked_at, api_key_id, user_id),
            )
        return cursor.rowcount > 0

    async def revoke_api_key(self, user_id: str, api_key_id: int):
        return await asyncio.to_thread(self._revoke_api_key_sync, user_id, api_key_id)

    def _get_user_by_api_key_sync(self, raw_token: str):
        now = isoformat(utcnow())
        with self._connect() as connection:
            row = connection.execute(
                """
                SELECT users.user_id, users.email, api_keys.id
                FROM api_keys
                JOIN users ON users.user_id = api_keys.user_id
                WHERE api_keys.token_hash = ? AND api_keys.revoked_at IS NULL
                """,
                (hash_token(raw_token),),
            ).fetchone()
            if row is None:
                return None
            connection.execute(
                "UPDATE api_keys SET last_used_at = ? WHERE id = ?",
                (now, row["id"]),
            )
        return AuthUser(user_id=row["user_id"], email=row["email"])

    async def get_user_by_api_key(self, raw_token: str):
        return await asyncio.to_thread(self._get_user_by_api_key_sync, raw_token)

    def _list_user_ids_sync(self):
        with self._connect() as connection:
            rows = connection.execute("SELECT user_id FROM users ORDER BY created_at ASC").fetchall()
        return [row["user_id"] for row in rows]

    async def list_user_ids(self):
        return await asyncio.to_thread(self._list_user_ids_sync)


class RealMemoryBackend:
    def __init__(self):
        self.runtime = agent.MemoryAgent()

    async def get_status(self, user_id: str):
        with agent.user_context(user_id):
            return agent.get_memory_stats()

    async def list_memories(self, user_id: str):
        with agent.user_context(user_id):
            return agent.read_all_memories()

    async def ingest_text(self, user_id: str, text: str, source: str):
        response = await self.runtime.ingest(text, user_id=user_id, source=source)
        return {"status": "ingested", "response": response}

    async def ingest_file(self, user_id: str, file_path: Path):
        return await agent.process_inbox_file(self.runtime, user_id, file_path)

    async def query(self, user_id: str, question: str):
        answer = await self.runtime.query(question, user_id=user_id)
        return {"question": question, "answer": answer}

    async def consolidate(self, user_id: str):
        response = await self.runtime.consolidate(user_id=user_id)
        return {"status": "done", "response": response}

    async def delete_memory(self, user_id: str, memory_id: int):
        with agent.user_context(user_id):
            return agent.delete_memory(memory_id)

    async def clear_memories(self, user_id: str):
        with agent.user_context(user_id):
            return agent.clear_all_memories()


def user_payload(user: AuthUser):
    return {"id": user.user_id, "email": user.email}


def json_error(message: str, status: int):
    return web.json_response({"error": message}, status=status)


def get_api_error_message(error: web.HTTPException):
    text = (error.text or "").strip()
    if text:
        try:
            payload = json.loads(text)
        except json.JSONDecodeError:
            payload = None
        if isinstance(payload, dict):
            nested_error = payload.get("error")
            if isinstance(nested_error, str) and nested_error.strip():
                return nested_error
        if not text.startswith(f"{error.status}:"):
            return text

    reason = (error.reason or "").strip()
    if reason and not reason.startswith(f"{error.status}:"):
        if error.status == 404 and reason == "Not Found":
            return "not found"
        return reason

    if error.status == 404:
        return "not found"
    return "request failed"


async def resolve_request_user(request: web.Request):
    api_key = request.headers.get("X-API-Key", "").strip()
    if api_key:
        api_user = await request.app[AUTH_STORE_KEY].get_user_by_api_key(api_key)
        if api_user is not None:
            request["auth_user"] = api_user
            request["auth_method"] = "api_key"
            return api_user

    authorization = request.headers.get("Authorization", "").strip()
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() == "bearer" and token.strip():
        jwt_user = await request.app[AUTH_STORE_KEY].get_user_by_access_token(token.strip())
        if jwt_user is not None:
            request["auth_user"] = jwt_user
            request["auth_method"] = "jwt"
            return jwt_user

    return None


@web.middleware
async def api_error_middleware(request: web.Request, handler):
    try:
        return await handler(request)
    except web.HTTPException as error:
        if request.path.startswith("/api/"):
            return web.json_response({"error": get_api_error_message(error)}, status=error.status)
        raise


@web.middleware
async def auth_middleware(request: web.Request, handler):
    await resolve_request_user(request)
    return await handler(request)


def require_authenticated_user(request: web.Request):
    user = request.get("auth_user")
    if user is None:
        raise web.HTTPUnauthorized(text='{"error":"authentication required"}', content_type="application/json")
    return user


def require_jwt_user(request: web.Request):
    user = require_authenticated_user(request)
    if request.get("auth_method") != "jwt":
        raise web.HTTPForbidden(text='{"error":"jwt authentication required"}', content_type="application/json")
    return user


def parse_json_body(data: dict[str, object], field: str):
    value = data.get(field)
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"missing '{field}' field")
    return value.strip()


def append_bytes(destination: Path, chunk: bytes):
    with destination.open("ab") as output_file:
        output_file.write(chunk)


def resolve_static_file(static_dir: Path, tail: str):
    if not tail:
        return None
    try:
        candidate = (static_dir / tail).resolve(strict=False)
    except OSError:
        return None
    if static_dir.resolve() not in candidate.parents:
        return None
    if candidate.exists() and candidate.is_file():
        return candidate
    return None


def register_static_routes(app: web.Application, static_dir: Path | None):
    if static_dir is None or not static_dir.exists():
        return

    async def handle_static(request: web.Request):
        tail = request.match_info.get("tail", "")
        # Keep the API namespace authoritative so the SPA fallback never masks backend errors.
        if request.path.startswith("/api/") or tail.startswith("api/"):
            raise web.HTTPNotFound()

        candidate = resolve_static_file(static_dir, tail)
        if candidate is not None:
            return web.FileResponse(candidate)
        index_file = static_dir / "index.html"
        if index_file.exists():
            return web.FileResponse(index_file)
        raise web.HTTPNotFound()

    app.router.add_get("/", handle_static)
    app.router.add_get("/{tail:.*}", handle_static)


def build_app(memory_backend, auth_db_path: Path, static_dir: Path | None):
    app = web.Application(middlewares=[api_error_middleware, auth_middleware])
    auth_store = AuthStore(auth_db_path)
    app[MEMORY_BACKEND_KEY] = memory_backend
    app[AUTH_STORE_KEY] = auth_store

    async def on_startup(_app: web.Application):
        await auth_store.ensure_schema()

    app.on_startup.append(on_startup)

    async def handle_healthz(_request: web.Request):
        return web.json_response({"status": "ok"})

    async def handle_register(request: web.Request):
        try:
            data = await request.json()
            email = parse_json_body(data, "email")
            password = parse_json_body(data, "password")
            user = await auth_store.create_user(email, password)
        except ValueError as error:
            return json_error(str(error), 400)
        token_payload = await auth_store.create_access_token(user)
        return web.json_response({"user": user_payload(user), **token_payload}, status=201)

    async def handle_login(request: web.Request):
        try:
            data = await request.json()
            email = parse_json_body(data, "email")
            password = parse_json_body(data, "password")
        except ValueError as error:
            return json_error(str(error), 400)

        user = await auth_store.authenticate_user(email, password)
        if user is None:
            return json_error("invalid credentials", 401)

        token_payload = await auth_store.create_access_token(user)
        return web.json_response({"user": user_payload(user), **token_payload})

    async def handle_logout(_request: web.Request):
        return web.json_response({"status": "logged_out"})

    async def handle_me(request: web.Request):
        user = require_authenticated_user(request)
        return web.json_response({"user": user_payload(user)})

    async def handle_list_api_keys(request: web.Request):
        user = require_jwt_user(request)
        api_keys = await auth_store.list_api_keys(user.user_id)
        return web.json_response({"api_keys": api_keys})

    async def handle_create_api_key(request: web.Request):
        user = require_jwt_user(request)
        try:
            data = await request.json()
            name = parse_json_body(data, "name")
            api_key = await auth_store.create_api_key(user.user_id, name)
        except ValueError as error:
            return json_error(str(error), 400)
        return web.json_response({"api_key": api_key}, status=201)

    async def handle_delete_api_key(request: web.Request):
        user = require_jwt_user(request)
        api_key_id = request.match_info.get("api_key_id", "").strip()
        if not api_key_id.isdigit():
            return json_error("invalid api key id", 400)
        deleted = await auth_store.revoke_api_key(user.user_id, int(api_key_id))
        if not deleted:
            return json_error("api key not found", 404)
        return web.json_response({"status": "revoked"})

    async def handle_status(request: web.Request):
        user = require_authenticated_user(request)
        payload = await memory_backend.get_status(user.user_id)
        return web.json_response(payload)

    async def handle_memories(request: web.Request):
        user = require_authenticated_user(request)
        payload = await memory_backend.list_memories(user.user_id)
        return web.json_response(payload)

    async def handle_ingest(request: web.Request):
        user = require_authenticated_user(request)
        try:
            data = await request.json()
            text = parse_json_body(data, "text")
            source = parse_json_body(data, "source")
        except ValueError as error:
            return json_error(str(error), 400)
        payload = await memory_backend.ingest_text(user.user_id, text, source)
        return web.json_response(payload)

    async def handle_ingest_file(request: web.Request):
        user = require_authenticated_user(request)
        try:
            reader = await request.multipart()
        except AssertionError:
            return json_error("multipart/form-data required", 400)

        field = await reader.next()
        if field is None or field.name != "file":
            return json_error("missing 'file' field", 400)

        filename = Path(field.filename or "").name
        if not filename:
            return json_error("missing uploaded filename", 400)

        inbox_dir = agent.get_user_inbox(user.user_id)
        destination = agent.build_unique_file_path(inbox_dir, filename)
        destination.write_bytes(b"")
        while True:
            chunk = await field.read_chunk(size=64 * 1024)
            if not chunk:
                break
            await asyncio.to_thread(append_bytes, destination, chunk)
        payload = await memory_backend.ingest_file(user.user_id, destination)
        return web.json_response(
            {
                "status": "ingested",
                "filename": destination.name,
                "response": payload.get("response", ""),
            }
        )

    async def handle_query(request: web.Request):
        user = require_authenticated_user(request)
        question = request.query.get("q", "").strip()
        if not question:
            return json_error("missing ?q= parameter", 400)
        payload = await memory_backend.query(user.user_id, question)
        return web.json_response(payload)

    async def handle_consolidate(request: web.Request):
        user = require_authenticated_user(request)
        payload = await memory_backend.consolidate(user.user_id)
        return web.json_response(payload)

    async def handle_delete_memory(request: web.Request):
        user = require_authenticated_user(request)
        try:
            data = await request.json()
            memory_id = data.get("memory_id")
            if not isinstance(memory_id, int):
                raise ValueError("missing 'memory_id' field")
        except ValueError as error:
            return json_error(str(error), 400)
        payload = await memory_backend.delete_memory(user.user_id, memory_id)
        return web.json_response(payload)

    async def handle_clear_memories(request: web.Request):
        user = require_authenticated_user(request)
        payload = await memory_backend.clear_memories(user.user_id)
        return web.json_response(payload)

    app.router.add_get("/healthz", handle_healthz)
    app.router.add_get("/api/healthz", handle_healthz)
    app.router.add_post("/api/auth/register", handle_register)
    app.router.add_post("/api/auth/login", handle_login)
    app.router.add_post("/api/auth/logout", handle_logout)
    app.router.add_get("/api/auth/me", handle_me)
    app.router.add_get("/api/auth/api-keys", handle_list_api_keys)
    app.router.add_post("/api/auth/api-keys", handle_create_api_key)
    app.router.add_delete("/api/auth/api-keys/{api_key_id}", handle_delete_api_key)
    app.router.add_get("/api/status", handle_status)
    app.router.add_get("/api/memories/status", handle_status)
    app.router.add_get("/api/memories", handle_memories)
    app.router.add_post("/api/memories/ingest", handle_ingest)
    app.router.add_post("/api/memories/ingest-file", handle_ingest_file)
    app.router.add_get("/api/memories/query", handle_query)
    app.router.add_post("/api/memories/consolidate", handle_consolidate)
    app.router.add_post("/api/memories/delete", handle_delete_memory)
    app.router.add_post("/api/memories/clear", handle_clear_memories)

    register_static_routes(app, static_dir)
    return app


async def list_known_user_ids(auth_store: AuthStore):
    configured_user_ids = set(await auth_store.list_user_ids())
    users_root = agent.get_data_root() / "users"
    users_root.mkdir(parents=True, exist_ok=True)
    # Union auth records with existing on-disk users so background jobs keep covering migrated data.
    for user_dir in sorted(users_root.iterdir()):
        if user_dir.is_dir():
            configured_user_ids.add(user_dir.name)
    return sorted(configured_user_ids)


async def scan_all_inboxes(memory_backend, auth_store: AuthStore):
    for user_id in await list_known_user_ids(auth_store):
        inbox_dir = agent.get_user_inbox(user_id)
        try:
            for file_path in sorted(inbox_dir.iterdir()):
                if file_path.name.startswith("."):
                    continue
                await memory_backend.ingest_file(user_id, file_path)
        except FileNotFoundError:
            continue
        except Exception:
            continue


async def watch_all_inboxes(memory_backend, auth_store: AuthStore, poll_interval: int = 5):
    while True:
        await scan_all_inboxes(memory_backend, auth_store)
        await asyncio.sleep(poll_interval)


async def consolidate_ready_users(memory_backend, auth_store: AuthStore):
    for user_id in await list_known_user_ids(auth_store):
        try:
            status = await memory_backend.get_status(user_id)
        except Exception:
            continue
        unconsolidated = status.get("unconsolidated")
        if isinstance(unconsolidated, int) and unconsolidated >= 2:
            try:
                await memory_backend.consolidate(user_id)
            except Exception:
                continue


async def consolidate_all_users(memory_backend, auth_store: AuthStore, interval_minutes: int = 30):
    while True:
        await asyncio.sleep(interval_minutes * 60)
        await consolidate_ready_users(memory_backend, auth_store)


async def run_server(args):
    os.environ["MEMORY_DATA_DIR"] = args.data_dir
    memory_backend = RealMemoryBackend()
    static_dir = Path(args.web_dist) if args.web_dist else None
    app = build_app(
        memory_backend=memory_backend,
        auth_db_path=Path(args.auth_db),
        static_dir=static_dir,
    )

    runner = web.AppRunner(app)
    await runner.setup()
    site = web.TCPSite(runner, "0.0.0.0", args.port)
    await site.start()

    auth_store = app[AUTH_STORE_KEY]
    background_tasks = [
        asyncio.create_task(watch_all_inboxes(memory_backend, auth_store)),
        asyncio.create_task(
            consolidate_all_users(
                memory_backend,
                auth_store,
                interval_minutes=args.consolidate_every,
            )
        ),
    ]

    try:
        await asyncio.gather(*background_tasks)
    except asyncio.CancelledError:
        pass
    finally:
        for background_task in background_tasks:
            background_task.cancel()
        await asyncio.gather(*background_tasks, return_exceptions=True)
        await runner.cleanup()


def main():
    parser = argparse.ArgumentParser(description="Always On Memory Agent unified server")
    parser.add_argument("--port", type=int, default=8888)
    parser.add_argument("--consolidate-every", type=int, default=30)
    parser.add_argument("--data-dir", default=str(agent.get_data_root()))
    parser.add_argument("--auth-db", default=str(agent.get_data_root() / "auth.db"))
    parser.add_argument("--web-dist", default=str(Path("web") / "dist"))
    args = parser.parse_args()

    loop = asyncio.new_event_loop()

    def shutdown(sig):
        for task in asyncio.all_tasks(loop):
            task.cancel()

    for sig in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(sig, shutdown, sig)

    try:
        loop.run_until_complete(run_server(args))
    except (KeyboardInterrupt, asyncio.CancelledError):
        pass
    finally:
        loop.close()


if __name__ == "__main__":
    main()
