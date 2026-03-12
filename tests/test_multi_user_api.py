import os
import tempfile
import unittest
from io import BytesIO
from pathlib import Path

from aiohttp import FormData
from aiohttp.test_utils import TestClient, TestServer

import agent


class FakeMemoryAgent:
    async def query(self, question: str, user_id: str = "") -> str:
        return f"query:{user_id}:{question}"

    async def ingest(self, text: str, user_id: str = "", source: str = "") -> str:
        effective_user_id = user_id or agent.DEFAULT_PUBLIC_USER_ID
        with agent.user_context(effective_user_id):
            agent.store_memory(
                raw_text=text,
                summary=text[:80],
                entities=["fake"],
                topics=["upload"],
                importance=0.5,
                source=source,
            )
        return f"ingested:{effective_user_id}:{source}:{text}"

    async def ingest_file(self, file_path: Path, user_id: str = "") -> str:
        text = file_path.read_text(encoding="utf-8", errors="replace")
        return await self.ingest(text, user_id=user_id, source=file_path.name)

    async def consolidate(self, user_id: str = "") -> str:
        return "consolidated"


class MultiUserApiTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.original_env = {
            "MEMORY_DATA_DIR": os.environ.get("MEMORY_DATA_DIR"),
            "MEMORY_API_KEYS": os.environ.get("MEMORY_API_KEYS"),
        }
        os.environ["MEMORY_DATA_DIR"] = self.temp_dir.name
        os.environ["MEMORY_API_KEYS"] = "alice:key-alice,bob:key-bob"
        self.agent = FakeMemoryAgent()
        self.client: TestClient | None = None

    async def asyncTearDown(self):
        if self.client is not None:
            await self.client.close()

        for key, value in self.original_env.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value

        self.temp_dir.cleanup()

    async def create_client(self) -> TestClient:
        app = agent.build_http(self.agent)
        client = TestClient(TestServer(app))
        await client.start_server()
        self.client = client
        return client

    def seed_memory(self, user_id: str, summary: str) -> None:
        with agent.user_context(user_id):
            agent.store_memory(
                raw_text=f"raw:{summary}",
                summary=summary,
                entities=["entity"],
                topics=["topic"],
                importance=0.6,
                source=f"{user_id}-seed",
            )

    async def test_status_requires_api_key(self):
        client = await self.create_client()

        response = await client.get("/status")

        self.assertEqual(response.status, 401)
        payload = await response.json()
        self.assertEqual(payload["error"], "missing api key")

    async def test_store_memory_creates_user_scoped_database_files(self):
        self.seed_memory("alice", "alice memory")
        self.seed_memory("bob", "bob memory")

        alice_db = Path(self.temp_dir.name) / "users" / "alice" / "memory.db"
        bob_db = Path(self.temp_dir.name) / "users" / "bob" / "memory.db"

        self.assertTrue(alice_db.exists())
        self.assertTrue(bob_db.exists())
        self.assertNotEqual(alice_db.read_bytes(), bob_db.read_bytes())

    async def test_memories_are_isolated_per_api_key(self):
        self.seed_memory("alice", "alice only memory")
        client = await self.create_client()

        response = await client.get("/memories", headers={"X-API-Key": "key-bob"})

        self.assertEqual(response.status, 200)
        payload = await response.json()
        self.assertEqual(payload["count"], 0)
        self.assertEqual(payload["memories"], [])

    async def test_clear_only_deletes_current_user_data(self):
        self.seed_memory("alice", "alice memory")
        self.seed_memory("bob", "bob memory")
        client = await self.create_client()

        clear_response = await client.post("/clear", headers={"X-API-Key": "key-alice"})
        self.assertEqual(clear_response.status, 200)

        alice_response = await client.get("/memories", headers={"X-API-Key": "key-alice"})
        bob_response = await client.get("/memories", headers={"X-API-Key": "key-bob"})

        alice_payload = await alice_response.json()
        bob_payload = await bob_response.json()
        self.assertEqual(alice_payload["count"], 0)
        self.assertEqual(bob_payload["count"], 1)

    async def test_ingest_file_uses_user_scoped_inbox_and_storage(self):
        client = await self.create_client()
        form = FormData()
        form.add_field(
            "file",
            BytesIO(b"alice upload content"),
            filename="note.txt",
            content_type="text/plain",
        )

        upload_response = await client.post(
            "/ingest-file",
            data=form,
            headers={"X-API-Key": "key-alice"},
        )

        self.assertEqual(upload_response.status, 200)

        alice_memories = await client.get("/memories", headers={"X-API-Key": "key-alice"})
        bob_memories = await client.get("/memories", headers={"X-API-Key": "key-bob"})
        alice_payload = await alice_memories.json()
        bob_payload = await bob_memories.json()

        self.assertEqual(alice_payload["count"], 1)
        self.assertEqual(bob_payload["count"], 0)
        self.assertTrue(
            (Path(self.temp_dir.name) / "users" / "alice" / "inbox" / "note.txt").exists()
        )


class OptionalApiKeyTests(unittest.IsolatedAsyncioTestCase):
    async def test_status_allows_anonymous_access_when_api_keys_are_unset(self):
        original_api_keys = os.environ.pop("MEMORY_API_KEYS", None)
        original_data_dir = os.environ.get("MEMORY_DATA_DIR")
        temp_dir = tempfile.TemporaryDirectory()
        os.environ["MEMORY_DATA_DIR"] = temp_dir.name

        client = TestClient(TestServer(agent.build_http(FakeMemoryAgent())))
        await client.start_server()

        try:
            response = await client.get("/status")
            self.assertEqual(response.status, 200)
        finally:
            await client.close()
            temp_dir.cleanup()
            if original_api_keys is not None:
                os.environ["MEMORY_API_KEYS"] = original_api_keys
            if original_data_dir is None:
                os.environ.pop("MEMORY_DATA_DIR", None)
            else:
                os.environ["MEMORY_DATA_DIR"] = original_data_dir


if __name__ == "__main__":
    unittest.main()
