"""D6 实际 SQLite 检索：active 隔离、空结果、失败、只读与绑定边界。"""
import hashlib
import unittest
from unittest.mock import patch
from uuid import UUID
from sqlalchemy import event
from knowledge.application import KnowledgeLibrary
from knowledge.storage import create_session_factory, create_sqlite_engine
from sqlalchemy.engine import URL
import test_import
from search_routes import add_search_routes


class SearchTests(unittest.TestCase):
    def setUp(self):
        test_import.ImportTests.setUp(self)
        # 检索使用只读连接，不借用导入写连接。
        self.read_engine = create_sqlite_engine(URL.create("sqlite+pysqlite", database=str(self.database)).render_as_string(hide_password=False))
        @event.listens_for(self.read_engine, "connect")
        def readonly(connection, _): connection.execute("PRAGMA query_only=ON")
        self.reader = KnowledgeLibrary(create_session_factory(self.read_engine))
        add_search_routes(self.app, self.store, self.reader, "read-test", "http://127.0.0.1:5173")
        self.search_headers = {**self.headers, "Authorization": "Bearer read-test", "Content-Type": "application/json", "X-Knowledge-Intent": "knowledge-search"}

    def tearDown(self):
        self.read_engine.dispose()
        test_import.ImportTests.tearDown(self)

    def search(self, query="knowledge", **kwargs):
        return self.client.post("/v1/workbench/search", json={"query": query}, headers=self.search_headers, **kwargs)

    def test_imported_file_search_is_readonly_and_exact_excerpt(self):
        imported = self.service.import_file("中文 资料.md", "# 资料\n\nknowledge 中文检索证据。\n".encode())
        before = hashlib.sha256(self.database.read_bytes()).hexdigest()
        response = self.search(); data = response.json()
        self.assertEqual(response.status_code, 200, data)
        self.assertEqual(data["scope"], "active"); self.assertEqual(data["mode"], "lexical")
        self.assertEqual(data["hits"][0]["documentId"], imported["document"]["id"])
        self.assertIn("中文检索证据", data["hits"][0]["excerpt"])
        self.assertEqual(before, hashlib.sha256(self.database.read_bytes()).hexdigest())
        self.assertEqual(response.headers["cache-control"], "no-store")

    def test_empty_results_are_successful(self):
        response = self.search("nohitunique")
        self.assertEqual(response.status_code, 200); self.assertEqual(response.json()["hits"], [])

    def test_new_head_excludes_old_text_and_stale_units(self):
        self.service.import_file("version.md", b"knowledge oldonlykeyword")
        current = self.service.import_file("version.md", b"knowledge newonlykeyword")
        self.assertEqual(self.search("oldonlykeyword").json()["hits"], [])
        hit = self.search("newonlykeyword").json()["hits"][0]
        self.assertEqual(hit["documentId"], current["document"]["id"])
        self.service.library.lifecycle.mark_stale(UUID(hit["unitId"]), reason="test")
        self.assertEqual(self.search("newonlykeyword").json()["hits"], [])

    def test_invalid_queries_and_controls_are_rejected(self):
        for query in ("", " ", "a" * 2001, "x\x00", 1, None):
            self.assertEqual(self.search(query).status_code, 400)
        for extra in ("mode", "include_stale", "source_id", "as_of", "database"):
            response = self.client.post("/v1/workbench/search", json={"query": "knowledge", extra: "x"}, headers=self.search_headers)
            self.assertEqual(response.status_code, 400)
        response = self.client.post("/v1/workbench/search", content='{"query":"a","query":"b"}', headers=self.search_headers)
        self.assertEqual(response.status_code, 400)

    def test_auth_origin_and_library_binding(self):
        for headers, code in (({}, 401), ({**self.search_headers, "Origin": "https://other.example"}, 403),
                              ({**self.search_headers, "X-Knowledge-Library": "0" * 64}, 409)):
            self.assertEqual(self.client.post("/v1/workbench/search", json={"query": "x"}, headers=headers).status_code, code)
        self.assertEqual(self.client.get("/v1/workbench/search", headers=self.search_headers).status_code, 405)
        self.assertEqual(self.client.post("/v1/workbench/search?database=x", json={"query": "x"}, headers=self.search_headers).status_code, 400)

    def test_retrieval_failure_is_not_no_results_and_does_not_leak(self):
        with patch.object(self.reader, "search", side_effect=RuntimeError("read-test private text")):
            response = self.search()
        self.assertEqual(response.status_code, 503); self.assertNotIn("hits", response.json())
        self.assertNotIn("read-test", response.text); self.assertNotIn("private text", response.text)

    def test_replaced_database_is_rejected(self):
        self.read_engine.dispose(); self.engine.dispose()
        other = self.database.with_name("replacement.db")
        other.write_bytes(self.database.read_bytes()); other.replace(self.database)
        self.assertEqual(self.search().status_code, 409)

    def test_long_evidence_is_bounded_without_fabricating_full_text(self):
        self.service.import_file("long.md", ("knowledge " + "中文" * 1000).encode())
        hit = self.search().json()["hits"][0]
        self.assertEqual(len(hit["excerpt"]), 1200); self.assertTrue(hit["truncated"])
        self.assertGreater(hit["endChar"] - hit["startChar"], 1200)


if __name__ == "__main__": unittest.main()
