import os
import tempfile
import unittest
from pathlib import Path

from aiohttp.test_utils import TestClient, TestServer

import server


class FakeMemoryBackend:
    def __init__(self):
        self.memories: dict[str, list[dict[str, object]]] = {}
        self.status_overrides: dict[str, dict[str, int]] = {}
        self.consolidate_calls: list[str] = []

    def _bucket(self, user_id: str) -> list[dict[str, object]]:
        return self.memories.setdefault(user_id, [])

    async def get_status(self, user_id: str) -> dict[str, int]:
        override = self.status_overrides.get(user_id)
        if override is not None:
            return override
        items = self._bucket(user_id)
        return {
            "total_memories": len(items),
            "unconsolidated": len(items),
            "consolidations": 0,
        }

    async def list_memories(self, user_id: str) -> dict[str, object]:
        items = list(reversed(self._bucket(user_id)))
        return {"count": len(items), "memories": items}

    async def ingest_text(self, user_id: str, text: str, source: str) -> dict[str, str]:
        memory_id = len(self._bucket(user_id)) + 1
        self._bucket(user_id).append(
            {
                "id": memory_id,
                "summary": text,
                "source": source,
                "created_at": "2026-03-11T00:00:00+00:00",
                "entities": [],
                "topics": [],
                "connections": [],
                "importance": 0.5,
                "consolidated": False,
            }
        )
        return {"status": "ingested", "response": text}

    async def ingest_file(self, user_id: str, file_path: Path) -> dict[str, str]:
        text = file_path.read_text(encoding="utf-8", errors="replace")
        return await self.ingest_text(user_id, text, file_path.name)

    async def query(self, user_id: str, question: str) -> dict[str, str]:
        return {"question": question, "answer": f"{user_id}:{question}"}

    async def consolidate(self, user_id: str) -> dict[str, str]:
        self.consolidate_calls.append(user_id)
        return {"status": "done", "response": f"consolidated:{user_id}"}

    async def delete_memory(self, user_id: str, memory_id: int) -> dict[str, object]:
        bucket = self._bucket(user_id)
        for index, memory in enumerate(bucket):
            if memory["id"] == memory_id:
                bucket.pop(index)
                return {"status": "deleted", "memory_id": memory_id}
        return {"status": "not_found", "memory_id": memory_id}

    async def clear_memories(self, user_id: str) -> dict[str, int | str]:
        count = len(self._bucket(user_id))
        self.memories[user_id] = []
        return {"status": "cleared", "memories_deleted": count, "files_deleted": 0}


class ServerAuthTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.original_memory_data_dir = os.environ.get("MEMORY_DATA_DIR")
        os.environ["MEMORY_DATA_DIR"] = self.temp_dir.name
        self.memory_backend = FakeMemoryBackend()
        self.app = server.build_app(
            memory_backend=self.memory_backend,
            auth_db_path=Path(self.temp_dir.name) / "auth.db",
            static_dir=None,
        )
        self.client = TestClient(TestServer(self.app))
        await self.client.start_server()

    async def asyncTearDown(self):
        await self.client.close()
        if self.original_memory_data_dir is None:
            os.environ.pop("MEMORY_DATA_DIR", None)
        else:
            os.environ["MEMORY_DATA_DIR"] = self.original_memory_data_dir
        self.temp_dir.cleanup()

    async def register(self, email: str, password: str):
        response = await self.client.post(
            "/api/auth/register",
            json={"email": email, "password": password},
        )
        self.assertEqual(response.status, 201)
        return response

    async def login(self, email: str, password: str):
        response = await self.client.post(
            "/api/auth/login",
            json={"email": email, "password": password},
        )
        self.assertEqual(response.status, 200)
        return response

    async def test_register_login_and_me_flow_uses_bearer_jwt(self):
        register_response = await self.register("alice@example.com", "alice-secret-123")
        payload = await register_response.json()
        self.assertEqual(payload["user"]["email"], "alice@example.com")
        self.assertEqual(payload["token_type"], "Bearer")
        self.assertTrue(payload["token"])
        self.assertTrue(payload["expires_at"])
        self.assertFalse(register_response.headers.getall("Set-Cookie", []))

        me_after_register = await self.client.get(
            "/api/auth/me",
            headers={"Authorization": f"Bearer {payload['token']}"},
        )
        self.assertEqual(me_after_register.status, 200)
        self.assertEqual((await me_after_register.json())["user"]["email"], "alice@example.com")

        login_response = await self.login("alice@example.com", "alice-secret-123")
        login_payload = await login_response.json()
        self.assertEqual(login_payload["token_type"], "Bearer")
        self.assertTrue(login_payload["token"])
        self.assertFalse(login_response.headers.getall("Set-Cookie", []))

        me_response = await self.client.get(
            "/api/auth/me",
            headers={"Authorization": f"Bearer {login_payload['token']}"},
        )
        self.assertEqual(me_response.status, 200)
        me_payload = await me_response.json()
        self.assertEqual(me_payload["user"]["email"], "alice@example.com")

    async def test_api_key_created_under_jwt_can_access_memory_api(self):
        await self.register("alice@example.com", "alice-secret-123")
        login_payload = await (await self.login("alice@example.com", "alice-secret-123")).json()
        auth_headers = {"Authorization": f"Bearer {login_payload['token']}"}

        create_response = await self.client.post(
            "/api/auth/api-keys",
            headers=auth_headers,
            json={"name": "cli"},
        )
        self.assertEqual(create_response.status, 201)
        api_key_payload = await create_response.json()
        raw_api_key = api_key_payload["api_key"]["token"]

        ingest_response = await self.client.post(
            "/api/memories/ingest",
            headers={"X-API-Key": raw_api_key},
            json={"text": "hello from api key", "source": "test"},
        )
        self.assertEqual(ingest_response.status, 200)

        memories_response = await self.client.get("/api/memories", headers={"X-API-Key": raw_api_key})
        self.assertEqual(memories_response.status, 200)
        memories_payload = await memories_response.json()
        self.assertEqual(memories_payload["count"], 1)
        self.assertEqual(memories_payload["memories"][0]["summary"], "hello from api key")

    async def test_jwt_user_and_api_key_user_are_isolated(self):
        await self.register("alice@example.com", "alice-secret-123")
        alice_login_payload = await (await self.login("alice@example.com", "alice-secret-123")).json()
        alice_headers = {"Authorization": f"Bearer {alice_login_payload['token']}"}
        create_response = await self.client.post(
            "/api/auth/api-keys",
            headers=alice_headers,
            json={"name": "alice-cli"},
        )
        alice_api_key = (await create_response.json())["api_key"]["token"]
        await self.client.post(
            "/api/memories/ingest",
            headers={"X-API-Key": alice_api_key},
            json={"text": "alice memory", "source": "alice"},
        )

        await self.register("bob@example.com", "bob-secret-123")
        bob_login_payload = await (await self.login("bob@example.com", "bob-secret-123")).json()
        bob_headers = {"Authorization": f"Bearer {bob_login_payload['token']}"}

        bob_memories_response = await self.client.get("/api/memories", headers=bob_headers)
        self.assertEqual(bob_memories_response.status, 200)
        bob_memories_payload = await bob_memories_response.json()
        self.assertEqual(bob_memories_payload["count"], 0)

        alice_memories_response = await self.client.get(
            "/api/memories",
            headers={"X-API-Key": alice_api_key},
        )
        self.assertEqual(alice_memories_response.status, 200)
        alice_memories_payload = await alice_memories_response.json()
        self.assertEqual(alice_memories_payload["count"], 1)

    async def test_api_key_auth_takes_precedence_over_bearer_token(self):
        await self.register("alice@example.com", "alice-secret-123")
        await self.register("bob@example.com", "bob-secret-123")
        bob_login_payload = await (await self.login("bob@example.com", "bob-secret-123")).json()
        create_response = await self.client.post(
            "/api/auth/api-keys",
            headers={"Authorization": f"Bearer {bob_login_payload['token']}"},
            json={"name": "bob-cli"},
        )
        bob_api_key = (await create_response.json())["api_key"]["token"]

        alice_login_payload = await (await self.login("alice@example.com", "alice-secret-123")).json()
        ingest_response = await self.client.post(
            "/api/memories/ingest",
            headers={
                "Authorization": f"Bearer {alice_login_payload['token']}",
                "X-API-Key": bob_api_key,
            },
            json={"text": "bob via explicit api key", "source": "mixed-auth"},
        )
        self.assertEqual(ingest_response.status, 200)

        alice_memories_response = await self.client.get(
            "/api/memories",
            headers={"Authorization": f"Bearer {alice_login_payload['token']}"},
        )
        self.assertEqual(alice_memories_response.status, 200)
        self.assertEqual((await alice_memories_response.json())["count"], 0)

        bob_memories_response = await self.client.get(
            "/api/memories",
            headers={"X-API-Key": bob_api_key},
        )
        self.assertEqual(bob_memories_response.status, 200)
        bob_memories_payload = await bob_memories_response.json()
        self.assertEqual(bob_memories_payload["count"], 1)
        self.assertEqual(bob_memories_payload["memories"][0]["source"], "mixed-auth")

    async def test_api_key_cannot_access_jwt_only_management_routes(self):
        await self.register("alice@example.com", "alice-secret-123")
        login_payload = await (await self.login("alice@example.com", "alice-secret-123")).json()
        create_response = await self.client.post(
            "/api/auth/api-keys",
            headers={"Authorization": f"Bearer {login_payload['token']}"},
            json={"name": "cli"},
        )
        api_key = (await create_response.json())["api_key"]["token"]

        list_response = await self.client.get(
            "/api/auth/api-keys",
            headers={"X-API-Key": api_key},
        )
        self.assertEqual(list_response.status, 403)
        self.assertEqual((await list_response.json())["error"], "jwt authentication required")

    async def test_static_spa_fallback_does_not_swallow_unknown_api_routes(self):
        static_dir = Path(self.temp_dir.name) / "dist"
        static_dir.mkdir(parents=True, exist_ok=True)
        (static_dir / "index.html").write_text("<!doctype html><title>web</title>", encoding="utf-8")

        app = server.build_app(
            memory_backend=self.memory_backend,
            auth_db_path=Path(self.temp_dir.name) / "static-auth.db",
            static_dir=static_dir,
        )
        client = TestClient(TestServer(app))
        await client.start_server()

        try:
            spa_response = await client.get("/console/memories")
            self.assertEqual(spa_response.status, 200)
            self.assertIn("text/html", spa_response.headers.get("Content-Type", ""))

            api_response = await client.get("/api/not-found")
            self.assertEqual(api_response.status, 404)
            self.assertIn("application/json", api_response.headers.get("Content-Type", ""))
            self.assertEqual((await api_response.json())["error"], "not found")
        finally:
            await client.close()

    async def test_background_consolidation_only_runs_for_ready_users(self):
        class FakeAuthStore:
            async def list_user_ids(self) -> list[str]:
                return ["alice", "bob"]

        self.memory_backend.status_overrides = {
            "alice": {"total_memories": 1, "unconsolidated": 1, "consolidations": 0},
            "bob": {"total_memories": 3, "unconsolidated": 2, "consolidations": 0},
        }

        await server.consolidate_ready_users(self.memory_backend, FakeAuthStore())

        self.assertEqual(self.memory_backend.consolidate_calls, ["bob"])


if __name__ == "__main__":
    unittest.main()
