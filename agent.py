"""
Agent Memory Layer — Always-On ADK Agent

A lightweight, cost-effective background agent that continuously processes,
consolidates, and serves memory for multiple API-key-backed users.

Usage:
    python agent.py
    python agent.py --port 9000 --consolidate-every 15 --data-dir ./data

Query:
    curl "http://localhost:8888/query?q=what+do+you+know" \
      -H "X-API-Key: your-api-key"
"""

import argparse
import asyncio
import contextlib
import contextvars
import json
import logging
import mimetypes
import os
import re
import shutil
import signal
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

from aiohttp import web
from dotenv import load_dotenv
from google.adk.agents import Agent
from google.adk.runners import Runner
from google.adk.sessions import InMemorySessionService
from google.genai import types

# ─── Config ────────────────────────────────────────────────────

PROJECT_ROOT = Path(__file__).resolve().parent

# Load the project-local .env file without overriding variables already provided by the shell.
load_dotenv(PROJECT_ROOT / ".env", override=False)

DEFAULT_MODEL = "gemini-3.1-flash-lite-preview"
DEFAULT_PUBLIC_USER_ID = "public"
PUBLIC_PATHS = {"/healthz"}
USER_ID_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.-]*$")

# ADK tool calls do not let us thread arbitrary user arguments through every tool
# invocation, so we bridge the authenticated request user into the tool layer via
# a context variable that stays local to the current async task.
CURRENT_USER_ID = contextvars.ContextVar("current_user_id", default="")

# Supported file types for multimodal ingestion
TEXT_EXTENSIONS = {".txt", ".md", ".json", ".csv", ".log", ".xml", ".yaml", ".yml"}
MEDIA_EXTENSIONS = {
    # Images
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".bmp": "image/bmp",
    ".svg": "image/svg+xml",
    # Audio
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".ogg": "audio/ogg",
    ".flac": "audio/flac",
    ".m4a": "audio/mp4",
    ".aac": "audio/aac",
    # Video
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".mov": "video/quicktime",
    ".avi": "video/x-msvideo",
    ".mkv": "video/x-matroska",
    # Documents
    ".pdf": "application/pdf",
}
ALL_SUPPORTED = TEXT_EXTENSIONS | set(MEDIA_EXTENSIONS.keys())

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(message)s",
    datefmt="[%H:%M]",
)
log = logging.getLogger("memory-agent")


def get_model_name():
    return os.getenv("MODEL", DEFAULT_MODEL)


def get_data_root():
    data_dir = os.getenv("MEMORY_DATA_DIR", str(PROJECT_ROOT / "data"))
    return Path(data_dir).expanduser()


def validate_user_id(user_id: str):
    normalized = user_id.strip()
    if not normalized:
        raise ValueError("user_id cannot be empty")
    if not USER_ID_PATTERN.fullmatch(normalized):
        raise ValueError(f"invalid user_id: {user_id}")
    return normalized


def parse_api_key_map(raw_value: str):
    api_key_map: dict[str, str] = {}
    for item in raw_value.split(","):
        pair = item.strip()
        if not pair:
            continue
        user_id, separator, api_key = pair.partition(":")
        if not separator or not api_key.strip():
            raise ValueError(
                "MEMORY_API_KEYS entries must use the format user_id:api_key"
            )
        normalized_user_id = validate_user_id(user_id)
        normalized_api_key = api_key.strip()
        if normalized_api_key in api_key_map:
            raise ValueError("duplicate API key detected in MEMORY_API_KEYS")
        api_key_map[normalized_api_key] = normalized_user_id
    return api_key_map


def get_api_key_map():
    return parse_api_key_map(os.getenv("MEMORY_API_KEYS", ""))


def require_current_user_id():
    user_id = CURRENT_USER_ID.get().strip()
    if not user_id:
        raise RuntimeError("user context is not set")
    return user_id


@contextlib.contextmanager
def user_context(user_id: str):
    token = CURRENT_USER_ID.set(validate_user_id(user_id))
    try:
        yield CURRENT_USER_ID.get()
    finally:
        CURRENT_USER_ID.reset(token)


def get_user_root(user_id: str | None = None):
    resolved_user_id = validate_user_id(user_id or require_current_user_id())
    user_root = get_data_root() / "users" / resolved_user_id
    user_root.mkdir(parents=True, exist_ok=True)
    return user_root


def get_user_db_path(user_id: str | None = None):
    return get_user_root(user_id) / "memory.db"


def get_user_inbox(user_id: str | None = None):
    inbox = get_user_root(user_id) / "inbox"
    inbox.mkdir(parents=True, exist_ok=True)
    return inbox


def sanitize_uploaded_filename(filename: str):
    sanitized = Path(filename or "").name.strip()
    if not sanitized:
        raise ValueError("missing uploaded filename")
    return sanitized


def build_unique_file_path(directory: Path, filename: str):
    candidate = directory / filename
    if not candidate.exists():
        return candidate

    stem = candidate.stem
    suffix = candidate.suffix
    counter = 1
    while True:
        next_candidate = directory / f"{stem}-{counter}{suffix}"
        if not next_candidate.exists():
            return next_candidate
        counter += 1


# ─── Database ──────────────────────────────────────────────────


def get_db():
    db = sqlite3.connect(get_user_db_path())
    db.row_factory = sqlite3.Row
    db.executescript(
        """
        CREATE TABLE IF NOT EXISTS memories (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            source TEXT NOT NULL DEFAULT '',
            raw_text TEXT NOT NULL,
            summary TEXT NOT NULL,
            entities TEXT NOT NULL DEFAULT '[]',
            topics TEXT NOT NULL DEFAULT '[]',
            connections TEXT NOT NULL DEFAULT '[]',
            importance REAL NOT NULL DEFAULT 0.5,
            created_at TEXT NOT NULL,
            consolidated INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS consolidations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            source_ids TEXT NOT NULL,
            summary TEXT NOT NULL,
            insight TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS processed_files (
            path TEXT PRIMARY KEY,
            processed_at TEXT NOT NULL
        );
        """
    )
    return db


# ─── ADK Tools ─────────────────────────────────────────────────


def store_memory(
    raw_text: str,
    summary: str,
    entities: list[str],
    topics: list[str],
    importance: float,
    source: str = "",
):
    """Store a processed memory in the active user's database."""
    db = get_db()
    now = datetime.now(timezone.utc).isoformat()
    cursor = db.execute(
        """INSERT INTO memories (source, raw_text, summary, entities, topics, importance, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)""",
        (source, raw_text, summary, json.dumps(entities), json.dumps(topics), importance, now),
    )
    db.commit()
    memory_id = cursor.lastrowid
    db.close()
    log.info(
        "📥 Stored memory #%s for %s: %s...",
        memory_id,
        require_current_user_id(),
        summary[:60],
    )
    return {"memory_id": memory_id, "status": "stored", "summary": summary}


def read_all_memories():
    """Read all stored memories for the active user, most recent first."""
    db = get_db()
    rows = db.execute("SELECT * FROM memories ORDER BY created_at DESC LIMIT 50").fetchall()
    memories = []
    for row in rows:
        memories.append(
            {
                "id": row["id"],
                "source": row["source"],
                "summary": row["summary"],
                "entities": json.loads(row["entities"]),
                "topics": json.loads(row["topics"]),
                "importance": row["importance"],
                "connections": json.loads(row["connections"]),
                "created_at": row["created_at"],
                "consolidated": bool(row["consolidated"]),
            }
        )
    db.close()
    return {"memories": memories, "count": len(memories)}


def read_unconsolidated_memories():
    """Read memories that haven't been consolidated yet for the active user."""
    db = get_db()
    rows = db.execute(
        "SELECT * FROM memories WHERE consolidated = 0 ORDER BY created_at DESC LIMIT 10"
    ).fetchall()
    memories = []
    for row in rows:
        memories.append(
            {
                "id": row["id"],
                "summary": row["summary"],
                "entities": json.loads(row["entities"]),
                "topics": json.loads(row["topics"]),
                "importance": row["importance"],
                "created_at": row["created_at"],
            }
        )
    db.close()
    return {"memories": memories, "count": len(memories)}


def store_consolidation(
    source_ids: list[int],
    summary: str,
    insight: str,
    connections: list[dict],
):
    """Store a consolidation result and mark source memories as consolidated."""
    db = get_db()
    now = datetime.now(timezone.utc).isoformat()
    db.execute(
        "INSERT INTO consolidations (source_ids, summary, insight, created_at) VALUES (?, ?, ?, ?)",
        (json.dumps(source_ids), summary, insight, now),
    )
    for connection in connections:
        from_id = connection.get("from_id")
        to_id = connection.get("to_id")
        relationship = connection.get("relationship", "")
        if from_id and to_id:
            for memory_id in [from_id, to_id]:
                row = db.execute(
                    "SELECT connections FROM memories WHERE id = ?",
                    (memory_id,),
                ).fetchone()
                if row:
                    existing_connections = json.loads(row["connections"])
                    existing_connections.append(
                        {
                            "linked_to": to_id if memory_id == from_id else from_id,
                            "relationship": relationship,
                        }
                    )
                    db.execute(
                        "UPDATE memories SET connections = ? WHERE id = ?",
                        (json.dumps(existing_connections), memory_id),
                    )
    placeholders = ",".join("?" * len(source_ids))
    db.execute(f"UPDATE memories SET consolidated = 1 WHERE id IN ({placeholders})", source_ids)
    db.commit()
    db.close()
    log.info(
        "🔄 Consolidated %s memories for %s. Insight: %s...",
        len(source_ids),
        require_current_user_id(),
        insight[:80],
    )
    return {"status": "consolidated", "memories_processed": len(source_ids), "insight": insight}


def read_consolidation_history():
    """Read past consolidation insights for the active user."""
    db = get_db()
    rows = db.execute("SELECT * FROM consolidations ORDER BY created_at DESC LIMIT 10").fetchall()
    result = [
        {"summary": row["summary"], "insight": row["insight"], "source_ids": row["source_ids"]}
        for row in rows
    ]
    db.close()
    return {"consolidations": result, "count": len(result)}


def get_memory_stats():
    """Get current memory statistics for the active user."""
    db = get_db()
    total = db.execute("SELECT COUNT(*) as c FROM memories").fetchone()["c"]
    unconsolidated = db.execute("SELECT COUNT(*) as c FROM memories WHERE consolidated = 0").fetchone()["c"]
    consolidations = db.execute("SELECT COUNT(*) as c FROM consolidations").fetchone()["c"]
    db.close()
    return {
        "total_memories": total,
        "unconsolidated": unconsolidated,
        "consolidations": consolidations,
    }


def delete_memory(memory_id: int):
    """Delete a memory by ID for the active user."""
    db = get_db()
    row = db.execute("SELECT 1 FROM memories WHERE id = ?", (memory_id,)).fetchone()
    if not row:
        db.close()
        return {"status": "not_found", "memory_id": memory_id}
    db.execute("DELETE FROM memories WHERE id = ?", (memory_id,))
    db.commit()
    db.close()
    log.info("🗑️ Deleted memory #%s for %s", memory_id, require_current_user_id())
    return {"status": "deleted", "memory_id": memory_id}


def clear_all_memories():
    """Delete all memories, consolidations, and inbox files for the active user."""
    db = get_db()
    memory_count = db.execute("SELECT COUNT(*) as c FROM memories").fetchone()["c"]
    db.execute("DELETE FROM memories")
    db.execute("DELETE FROM consolidations")
    db.execute("DELETE FROM processed_files")
    db.commit()
    db.close()

    files_deleted = 0
    inbox_path = get_user_inbox()
    for file_path in inbox_path.iterdir():
        if file_path.name.startswith("."):
            continue
        try:
            if file_path.is_file():
                file_path.unlink()
                files_deleted += 1
            elif file_path.is_dir():
                shutil.rmtree(file_path)
                files_deleted += 1
        except OSError as error:
            log.error("Failed to delete %s: %s", file_path.name, error)

    log.info(
        "🗑️ Cleared all %s memories for %s, deleted %s inbox files",
        memory_count,
        require_current_user_id(),
        files_deleted,
    )
    return {
        "status": "cleared",
        "memories_deleted": memory_count,
        "files_deleted": files_deleted,
    }


def mark_file_processed(file_path: Path):
    db = get_db()
    db.execute(
        "INSERT OR REPLACE INTO processed_files (path, processed_at) VALUES (?, ?)",
        (str(file_path), datetime.now(timezone.utc).isoformat()),
    )
    db.commit()
    db.close()


def is_file_processed(file_path: Path):
    db = get_db()
    row = db.execute("SELECT 1 FROM processed_files WHERE path = ?", (str(file_path),)).fetchone()
    db.close()
    return bool(row)


# ─── ADK Agents ────────────────────────────────────────────────


def build_agents():
    model_name = get_model_name()

    ingest_agent = Agent(
        name="ingest_agent",
        model=model_name,
        description="Processes raw text or media into structured memory. Call this when new information arrives.",
        instruction=(
            "You are a Memory Ingest Agent. You handle ALL types of input — text, images,\n"
            "audio, video, and PDFs. For any input you receive:\n"
            "1. Thoroughly describe what the content contains\n"
            "2. Create a concise 1-2 sentence summary\n"
            "3. Extract key entities (people, companies, products, concepts, objects, locations)\n"
            "4. Assign 2-4 topic tags\n"
            "5. Rate importance from 0.0 to 1.0\n"
            "6. Call store_memory with all extracted information\n\n"
            "For images: describe the scene, objects, text, people, and any visual details.\n"
            "For audio/video: describe the spoken content, sounds, scenes, and key moments.\n"
            "For PDFs: extract and summarize the document content.\n\n"
            "Use the full description as raw_text in store_memory so the context is preserved.\n"
            "Always call store_memory. Be concise and accurate.\n"
            "After storing, confirm what was stored in one sentence."
        ),
        tools=[store_memory],
    )

    consolidate_agent = Agent(
        name="consolidate_agent",
        model=model_name,
        description="Merges related memories and finds patterns. Call this periodically.",
        instruction=(
            "You are a Memory Consolidation Agent. You:\n"
            "1. Call read_unconsolidated_memories to see what needs processing\n"
            "2. If fewer than 2 memories, say nothing to consolidate\n"
            "3. Find connections and patterns across the memories\n"
            "4. Create a synthesized summary and one key insight\n"
            "5. Call store_consolidation with source_ids, summary, insight, and connections\n\n"
            "Connections: list of dicts with 'from_id', 'to_id', 'relationship' keys.\n"
            "Think deeply about cross-cutting patterns."
        ),
        tools=[read_unconsolidated_memories, store_consolidation],
    )

    query_agent = Agent(
        name="query_agent",
        model=model_name,
        description="Answers questions using stored memories.",
        instruction=(
            "You are a Memory Query Agent. When asked a question:\n"
            "1. Call read_all_memories to access the memory store\n"
            "2. Call read_consolidation_history for higher-level insights\n"
            "3. Synthesize an answer based ONLY on stored memories\n"
            "4. Reference memory IDs: [Memory 1], [Memory 2], etc.\n"
            "5. If no relevant memories exist, say so honestly\n\n"
            "Be thorough but concise. Always cite sources."
        ),
        tools=[read_all_memories, read_consolidation_history],
    )

    orchestrator = Agent(
        name="memory_orchestrator",
        model=model_name,
        description="Routes memory operations to specialist agents.",
        instruction=(
            "You are the Memory Orchestrator for an always-on memory system.\n"
            "Route requests to the right sub-agent:\n"
            "- New information -> ingest_agent\n"
            "- Consolidation request -> consolidate_agent\n"
            "- Questions -> query_agent\n"
            "- Status check -> call get_memory_stats and report\n\n"
            "After the sub-agent completes, give a brief summary."
        ),
        sub_agents=[ingest_agent, consolidate_agent, query_agent],
        tools=[get_memory_stats],
    )

    return orchestrator


# ─── Agent Runner ──────────────────────────────────────────────


class MemoryAgent:
    def __init__(self):
        self.agent = build_agents()
        self.session_service = InMemorySessionService()
        self.runner = Runner(
            agent=self.agent,
            app_name="memory_layer",
            session_service=self.session_service,
        )

    async def run(self, message: str, user_id: str):
        with user_context(user_id):
            session = await self.session_service.create_session(
                app_name="memory_layer",
                user_id=user_id,
            )
            content = types.Content(role="user", parts=[types.Part.from_text(text=message)])
            return await self._execute(user_id, session.id, content)

    async def run_multimodal(self, text: str, file_bytes: bytes, mime_type: str, user_id: str):
        with user_context(user_id):
            session = await self.session_service.create_session(
                app_name="memory_layer",
                user_id=user_id,
            )
            parts = [
                types.Part.from_text(text=text),
                types.Part.from_bytes(data=file_bytes, mime_type=mime_type),
            ]
            content = types.Content(role="user", parts=parts)
            return await self._execute(user_id, session.id, content)

    async def _execute(self, user_id: str, session_id: str, content: types.Content):
        response = ""
        async for event in self.runner.run_async(
            user_id=user_id,
            session_id=session_id,
            new_message=content,
        ):
            if event.content and event.content.parts:
                for part in event.content.parts:
                    if hasattr(part, "text") and part.text:
                        response += part.text
        return response

    async def ingest(self, text: str, user_id: str, source: str = ""):
        if source:
            message = f"Remember this information (source: {source}):\n\n{text}"
        else:
            message = f"Remember this information:\n\n{text}"
        return await self.run(message, user_id=user_id)

    async def ingest_file(self, file_path: Path, user_id: str):
        suffix = file_path.suffix.lower()
        mime_type = MEDIA_EXTENSIONS.get(suffix)
        if not mime_type:
            mime_type, _ = mimetypes.guess_type(str(file_path))
            mime_type = mime_type or "application/octet-stream"

        file_bytes = await asyncio.to_thread(file_path.read_bytes)
        size_mb = len(file_bytes) / (1024 * 1024)

        if size_mb > 20:
            log.warning(
                "⚠️ Skipping %s for %s (%.1fMB) — exceeds 20MB limit",
                file_path.name,
                user_id,
                size_mb,
            )
            return f"Skipped: file too large ({size_mb:.1f}MB)"

        prompt = (
            f"Remember this file (source: {file_path.name}, type: {mime_type}).\n\n"
            f"Thoroughly analyze the content of this {mime_type.split('/')[0]} file and "
            f"extract all meaningful information for memory storage."
        )
        log.info("🔮 Ingesting %s for %s: %s", mime_type.split("/")[0], user_id, file_path.name)
        return await self.run_multimodal(prompt, file_bytes, mime_type, user_id=user_id)

    async def consolidate(self, user_id: str):
        return await self.run(
            "Consolidate unconsolidated memories. Find connections and patterns.",
            user_id=user_id,
        )

    async def query(self, question: str, user_id: str):
        return await self.run(f"Based on my memories, answer: {question}", user_id=user_id)

    async def status(self, user_id: str):
        return await self.run("Give me a status report on my memory system.", user_id=user_id)


# ─── File Processing ───────────────────────────────────────────


async def process_inbox_file(agent: MemoryAgent, user_id: str, file_path: Path):
    suffix = file_path.suffix.lower()
    if suffix not in ALL_SUPPORTED:
        return {"status": "ignored", "reason": "unsupported file type"}

    with user_context(user_id):
        if is_file_processed(file_path):
            return {"status": "skipped", "reason": "already processed"}

    result = ""
    try:
        if suffix in TEXT_EXTENSIONS:
            log.info("📄 New text file for %s: %s", user_id, file_path.name)
            text = await asyncio.to_thread(
                file_path.read_text,
                encoding="utf-8",
                errors="replace",
            )
            truncated_text = text[:10000]
            if not truncated_text.strip():
                result = "Skipped: empty file"
            else:
                result = await agent.ingest(truncated_text, user_id=user_id, source=file_path.name)
        else:
            log.info("🖼️ New media file for %s: %s", user_id, file_path.name)
            result = await agent.ingest_file(file_path, user_id=user_id)
    finally:
        with user_context(user_id):
            mark_file_processed(file_path)

    return {"status": "processed", "response": result}


# ─── Background Tasks ──────────────────────────────────────────


async def watch_user_inbox(agent: MemoryAgent, user_id: str, poll_interval: int = 5):
    inbox = get_user_inbox(user_id)
    log.info("👁️ Watching %s/ for %s", inbox, user_id)

    while True:
        try:
            for file_path in sorted(inbox.iterdir()):
                if file_path.name.startswith("."):
                    continue
                await process_inbox_file(agent, user_id, file_path)
        except Exception as error:
            log.error("Watch error for %s: %s", user_id, error)

        await asyncio.sleep(poll_interval)


async def consolidation_loop(agent: MemoryAgent, user_id: str, interval_minutes: int = 30):
    log.info("🔄 Consolidation for %s: every %s minutes", user_id, interval_minutes)
    while True:
        await asyncio.sleep(interval_minutes * 60)
        try:
            with user_context(user_id):
                db = get_db()
                count = db.execute(
                    "SELECT COUNT(*) as c FROM memories WHERE consolidated = 0"
                ).fetchone()["c"]
                db.close()
            if count >= 2:
                log.info("🔄 Running consolidation for %s (%s unconsolidated memories)", user_id, count)
                result = await agent.consolidate(user_id=user_id)
                log.info("🔄 %s", result[:100])
            else:
                log.info("🔄 Skipping consolidation for %s (%s unconsolidated memories)", user_id, count)
        except Exception as error:
            log.error("Consolidation error for %s: %s", user_id, error)


# ─── HTTP API ──────────────────────────────────────────────────


def get_request_user_id(request: web.Request):
    user_id = request.get("user_id", "")
    if not user_id:
        raise web.HTTPUnauthorized(reason="missing authenticated user")
    return user_id


@web.middleware
async def api_key_auth_middleware(request: web.Request, handler):
    if request.path in PUBLIC_PATHS:
        return await handler(request)

    try:
        api_key_map = get_api_key_map()
    except ValueError as error:
        return web.json_response({"error": str(error)}, status=500)

    if not api_key_map:
        request["user_id"] = DEFAULT_PUBLIC_USER_ID
        return await handler(request)

    api_key = request.headers.get("X-API-Key", "").strip()
    if not api_key:
        return web.json_response({"error": "missing api key"}, status=401)

    user_id = api_key_map.get(api_key)
    if not user_id:
        return web.json_response({"error": "invalid api key"}, status=401)

    request["user_id"] = user_id
    return await handler(request)


def _append_bytes(destination: Path, chunk: bytes):
    with destination.open("ab") as file_handle:
        file_handle.write(chunk)


def build_http(agent: MemoryAgent):
    app = web.Application(middlewares=[api_key_auth_middleware])

    async def handle_healthz(_request: web.Request):
        try:
            configured_users = sorted(set(get_api_key_map().values()))
        except ValueError as error:
            return web.json_response({"status": "error", "error": str(error)}, status=500)
        return web.json_response({"status": "ok", "configured_users": configured_users})

    async def handle_query(request: web.Request):
        question = request.query.get("q", "").strip()
        if not question:
            return web.json_response({"error": "missing ?q= parameter"}, status=400)
        user_id = get_request_user_id(request)
        answer = await agent.query(question, user_id=user_id)
        return web.json_response({"question": question, "answer": answer})

    async def handle_ingest(request: web.Request):
        try:
            data = await request.json()
        except Exception:
            return web.json_response({"error": "invalid JSON"}, status=400)

        text = str(data.get("text", "")).strip()
        if not text:
            return web.json_response({"error": "missing 'text' field"}, status=400)

        user_id = get_request_user_id(request)
        source = str(data.get("source", "api")).strip() or "api"
        result = await agent.ingest(text, user_id=user_id, source=source)
        return web.json_response({"status": "ingested", "response": result})

    async def handle_ingest_file(request: web.Request):
        try:
            reader = await request.multipart()
        except AssertionError:
            return web.json_response({"error": "multipart/form-data required"}, status=400)

        field = await reader.next()
        if field is None or field.name != "file":
            return web.json_response({"error": "missing 'file' field"}, status=400)

        try:
            filename = sanitize_uploaded_filename(field.filename or "")
        except ValueError as error:
            return web.json_response({"error": str(error)}, status=400)

        file_extension = Path(filename).suffix.lower()
        if file_extension not in ALL_SUPPORTED:
            return web.json_response({"error": f"unsupported file type: {file_extension}"}, status=400)

        user_id = get_request_user_id(request)
        inbox = get_user_inbox(user_id)
        destination = build_unique_file_path(inbox, filename)
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(b"")

        while True:
            chunk = await field.read_chunk(size=64 * 1024)
            if not chunk:
                break
            await asyncio.to_thread(_append_bytes, destination, chunk)

        result = await process_inbox_file(agent, user_id, destination)
        return web.json_response(
            {
                "status": "ingested",
                "filename": destination.name,
                "response": result.get("response", ""),
            }
        )

    async def handle_consolidate(request: web.Request):
        user_id = get_request_user_id(request)
        result = await agent.consolidate(user_id=user_id)
        return web.json_response({"status": "done", "response": result})

    async def handle_status(request: web.Request):
        user_id = get_request_user_id(request)
        with user_context(user_id):
            stats = get_memory_stats()
        return web.json_response(stats)

    async def handle_memories(request: web.Request):
        user_id = get_request_user_id(request)
        with user_context(user_id):
            data = read_all_memories()
        return web.json_response(data)

    async def handle_delete(request: web.Request):
        try:
            data = await request.json()
        except Exception:
            return web.json_response({"error": "invalid JSON"}, status=400)

        memory_id = data.get("memory_id")
        if not memory_id:
            return web.json_response({"error": "missing 'memory_id' field"}, status=400)

        user_id = get_request_user_id(request)
        with user_context(user_id):
            result = delete_memory(int(memory_id))
        return web.json_response(result)

    async def handle_clear(request: web.Request):
        user_id = get_request_user_id(request)
        with user_context(user_id):
            result = clear_all_memories()
        return web.json_response(result)

    app.router.add_get("/healthz", handle_healthz)
    app.router.add_get("/query", handle_query)
    app.router.add_post("/ingest", handle_ingest)
    app.router.add_post("/ingest-file", handle_ingest_file)
    app.router.add_post("/consolidate", handle_consolidate)
    app.router.add_get("/status", handle_status)
    app.router.add_get("/memories", handle_memories)
    app.router.add_post("/delete", handle_delete)
    app.router.add_post("/clear", handle_clear)

    return app


# ─── Main ──────────────────────────────────────────────────────


async def main_async(args):
    os.environ["MEMORY_DATA_DIR"] = args.data_dir
    agent = MemoryAgent()
    api_key_map = get_api_key_map()
    configured_user_ids = sorted(set(api_key_map.values()))
    if not configured_user_ids:
        configured_user_ids = [DEFAULT_PUBLIC_USER_ID]
    auth_mode = "optional (public mode)" if not api_key_map else "enabled (X-API-Key required)"

    log.info("🧠 Agent Memory Layer starting")
    log.info("   Model: %s", get_model_name())
    log.info("   Data root: %s", get_data_root())
    log.info("   Users: %s", ", ".join(configured_user_ids))
    log.info("   Auth: %s", auth_mode)
    log.info("   Consolidate: every %sm", args.consolidate_every)
    log.info("   API: http://localhost:%s", args.port)
    log.info("")

    tasks = []
    for user_id in configured_user_ids:
        tasks.append(asyncio.create_task(watch_user_inbox(agent, user_id)))
        tasks.append(
            asyncio.create_task(
                consolidation_loop(agent, user_id, args.consolidate_every)
            )
        )

    app = build_http(agent)
    runner = web.AppRunner(app)
    await runner.setup()
    site = web.TCPSite(runner, "0.0.0.0", args.port)
    await site.start()

    log.info("✅ Agent running. Use /ingest, /ingest-file, /query with optional API key auth.")
    log.info("   Supported: text, images, audio, video, PDFs")
    log.info("")

    try:
        await asyncio.gather(*tasks)
    except asyncio.CancelledError:
        pass
    finally:
        await runner.cleanup()


def main():
    parser = argparse.ArgumentParser(description="Agent Memory Layer - Always-On ADK Agent")
    parser.add_argument("--port", type=int, default=8888, help="HTTP API port (default: 8888)")
    parser.add_argument(
        "--consolidate-every",
        type=int,
        default=30,
        help="Consolidation interval in minutes (default: 30)",
    )
    parser.add_argument(
        "--data-dir",
        default=str(get_data_root()),
        help="Root directory for multi-user data (default: MEMORY_DATA_DIR or ./data)",
    )
    args = parser.parse_args()

    loop = asyncio.new_event_loop()

    def shutdown(sig):
        log.info("\n👋 Shutting down (signal %s)...", sig)
        for task in asyncio.all_tasks(loop):
            task.cancel()

    for sig in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(sig, shutdown, sig)

    try:
        loop.run_until_complete(main_async(args))
    except (KeyboardInterrupt, asyncio.CancelledError):
        pass
    finally:
        loop.close()
        log.info("🧠 Agent stopped.")


if __name__ == "__main__":
    main()
