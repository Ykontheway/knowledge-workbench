"""D3 只读接口的实际 SQLite 验收；不使用业务资料库。"""

from __future__ import annotations

import hashlib
import os
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from uuid import uuid4

from fastapi import FastAPI
from fastapi.testclient import TestClient
from knowledge.application import KnowledgeLibrary
from knowledge.storage import create_schema, create_session_factory, create_sqlite_engine
from sqlalchemy.engine import URL

from library_store import LibraryError, LibraryStore, display_locator
from workbench_server import add_library_routes


class LibraryTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix="knowledge-d3-")
        # Windows 不允许文件名含 ?；各平台保留合法的 URI 编码边界字符。
        special = "#%" if os.name == "nt" else "?#%"
        self.root = Path(self.temporary.name).resolve() / f"中文 空格 {special}"
        self.root.mkdir()
        self.database = self.root / f"资料库 {special}.db"
        self.engine = create_sqlite_engine(URL.create("sqlite+pysqlite", database=str(self.database)).render_as_string(hide_password=False))
        create_schema(self.engine)
        self.library = KnowledgeLibrary(create_session_factory(self.engine))
        self.source = self.root / "中文 文档.md"
        self.source.write_text("# 初始资料\n\n第一版知识。\n", encoding="utf-8")
        self.library.import_path(self.source)
        self.source.write_text("# 更新资料\n\n第二版知识。\n", encoding="utf-8")
        self.library.import_path(self.source)
        self.store = LibraryStore(self.database)
        app = FastAPI()
        add_library_routes(app, self.store, "d3-test-key")
        self.client = TestClient(app)
        self.headers = {"Authorization": "Bearer d3-test-key"}

    def tearDown(self):
        self.client.close()
        self.engine.dispose()
        self.temporary.cleanup()

    def get(self, path):
        return self.client.get("/v1/workbench/library/" + path, headers=self.headers)

    def test_actual_versions_and_readonly_database(self):
        before = hashlib.sha256(self.database.read_bytes()).hexdigest()
        response = self.get("sources?limit=1&offset=0")
        self.assertEqual(response.status_code, 200)
        sources = response.json()
        self.assertEqual(sources["total"], 1)
        self.assertEqual(sources["items"][0]["versionCount"], 2)
        self.assertEqual(sources["library"]["databasePath"], str(self.database))
        source_id = sources["items"][0]["id"]
        first = self.get(f"documents?limit=1&offset=0&source_id={source_id}").json()
        second = self.get(f"documents?limit=1&offset=1&source_id={source_id}").json()
        self.assertEqual(first["total"], 2)
        self.assertNotEqual(first["items"][0]["id"], second["items"][0]["id"])
        self.assertNotEqual(first["items"][0]["checksum"], second["items"][0]["checksum"])
        self.assertEqual(before, hashlib.sha256(self.database.read_bytes()).hexdigest())
        with closing(self.store.connect()) as connection:
            with self.assertRaises(sqlite3.OperationalError):
                connection.execute("DELETE FROM documents")

    def test_pagination_over_many_sources_has_no_overlap(self):
        for index in range(24):
            path = self.root / f"资料 {index:02}.txt"
            path.write_text(f"来源 {index} 的知识\n", encoding="utf-8")
            self.library.import_path(path)
        first = self.get("sources?limit=20&offset=0").json()
        second = self.get("sources?limit=20&offset=20").json()
        self.assertEqual(first["total"], 25)
        self.assertEqual(len(first["items"]), 20)
        self.assertEqual(len(second["items"]), 5)
        self.assertFalse({x["id"] for x in first["items"]} & {x["id"] for x in second["items"]})
        self.assertEqual(first["library"]["id"], second["library"]["id"])

    def test_authentication_and_get_only(self):
        self.assertEqual(self.client.get("/v1/workbench/library/sources").status_code, 401)
        self.assertEqual(self.client.get("/v1/workbench/library/sources", headers={"Authorization": "Bearer wrong"}).status_code, 401)
        self.assertEqual(self.client.post("/v1/workbench/library/documents", headers=self.headers).status_code, 405)
        self.assertEqual(self.get("sources").headers["cache-control"], "no-store")

    def test_unknown_and_duplicate_query_parameters_are_rejected(self):
        for path in ["sources?database=elsewhere.db", "sources?limit=1&limit=2", "documents?source_id=", "documents?source_id=not-an-id", "sources?offset=-1", "documents?limit=0", "sources?limit=101", "sources?offset=100001"]:
            with self.subTest(path=path):
                self.assertIn(self.get(path).status_code, (400, 422))
        self.assertEqual(self.get(f"documents?source_id={uuid4()}").status_code, 404)

    def test_empty_prepared_database_is_read_success(self):
        empty = self.root / "空库.db"
        engine = create_sqlite_engine(URL.create("sqlite+pysqlite", database=str(empty)).render_as_string(hide_password=False))
        try:
            create_schema(engine)
            page = LibraryStore(empty).page("sources", 20, 0)
            self.assertEqual(page["total"], 0)
            self.assertEqual(page["items"], [])
            self.assertNotEqual(page["library"]["id"], self.store.library_id)
        finally:
            engine.dispose()

    def test_library_replacement_cannot_reuse_binding(self):
        self.engine.dispose()
        original = self.root / "original.db"
        self.database.rename(original)
        self.database.write_bytes(original.read_bytes())
        response = self.get("sources")
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json(), {"error": "library_changed"})

    def test_missing_database_is_not_created(self):
        path = self.root / "missing.db"
        with self.assertRaises(FileNotFoundError):
            LibraryStore(path)
        self.assertFalse(path.exists())

    def test_schema_failure_and_locator_redaction(self):
        path = self.root / "unrelated.db"
        sqlite3.connect(path).close()
        with self.assertRaises(LibraryError):
            LibraryStore(path)
        self.assertEqual(display_locator("postgresql://user:password@example.com/db?token=secret#fragment"), "postgresql://example.com/db")


if __name__ == "__main__":
    unittest.main()
