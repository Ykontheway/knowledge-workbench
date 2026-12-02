"""D4 实际单文件导入与能力边界；仅使用临时数据库。"""
from __future__ import annotations
import hashlib
import tempfile
import unittest
from pathlib import Path
from urllib.parse import urlencode
from uuid import UUID
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.engine import URL
from knowledge.storage import create_sqlite_engine, create_schema

from import_service import ImportService, MAX_BYTES
from import_routes import add_import_routes
from library_store import LibraryError, LibraryStore
from workbench_server import add_library_routes


class ImportTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="knowledge-d4-")
        self.database = Path(self.temp.name).resolve() / "中文 资料库.db"
        self.engine = create_sqlite_engine(URL.create("sqlite+pysqlite", database=str(self.database)).render_as_string(hide_password=False))
        create_schema(self.engine)
        self.store = LibraryStore(self.database)
        self.service = ImportService(self.store, self.engine)
        self.app = FastAPI()
        add_library_routes(self.app, self.store, "read-test")
        add_import_routes(self.app, self.store, "read-test", self.service, "write-test", "http://127.0.0.1:5173")
        self.client = TestClient(self.app)
        self.headers = {"Authorization": "Bearer write-test", "Origin": "http://127.0.0.1:5173",
                        "X-Knowledge-Intent": "single-file-import", "X-Knowledge-Library": self.store.library_id,
                        "Content-Type": "application/octet-stream"}

    def tearDown(self):
        self.client.close()
        self.engine.dispose()
        self.temp.cleanup()

    def post(self, name="中文 说明.md", body="# Knowledge\n\nknowledge 工作台上传验证。\n".encode(), headers=None):
        return self.client.post("/v1/workbench/imports?" + urlencode({"filename": name}), content=body, headers=headers or self.headers)

    def test_actual_upload_is_listed_and_searchable(self):
        before = hashlib.sha256(self.database.read_bytes()).hexdigest()
        response = self.post()
        self.assertEqual(response.status_code, 200, response.text)
        result = response.json()
        self.assertTrue(result["document"]["created"])
        self.assertGreater(result["document"]["unitCount"], 0)
        self.assertNotEqual(before, hashlib.sha256(self.database.read_bytes()).hexdigest())
        docs = self.store.page("documents", 20, 0, result["document"]["sourceId"])
        self.assertEqual(docs["items"][0]["id"], result["document"]["id"])
        self.assertEqual(docs["library"]["documentCount"], 1)
        self.assertTrue(self.service.library.search("knowledge", source_id=UUID(result["document"]["sourceId"])).hits)
        self.assertNotIn("write-test", response.text)
        self.assertEqual(response.headers["cache-control"], "no-store")

    def test_same_filename_uses_upstream_version_identity(self):
        first = self.post().json()
        repeat = self.post().json()
        changed = self.post(body=b"# Knowledge\n\nknowledge updated version.").json()
        self.assertFalse(repeat["document"]["created"])
        self.assertEqual(first["document"]["id"], repeat["document"]["id"])
        self.assertEqual(first["document"]["sourceId"], changed["document"]["sourceId"])
        self.assertNotEqual(first["document"]["id"], changed["document"]["id"])
        self.assertEqual(changed["library"]["documentCount"], 2)
        restored = self.post().json()
        self.assertTrue(restored["document"]["reverted"])

    def test_utf8_bom_and_crlf_txt(self):
        response = self.post("中文 空格.TXT", b"\xef\xbb\xbfknowledge\r\n\r\nplain text\r\n")
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["document"]["contentType"], "text")

    def test_invalid_files_do_not_write(self):
        before = hashlib.sha256(self.database.read_bytes()).hexdigest()
        cases = [("../escape.md", b"text", 400), ("C:\\a.md", b"text", 400), ("CON.txt", b"text", 400),
                 ("file.pdf", b"text", 415), ("a.md", b"\xff", 422), ("a.md", b"\x00abc", 422),
                 ("a.txt", b" \r\n", 422), ("a.md", b"x" * (MAX_BYTES + 1), 413)]
        for name, body, code in cases:
            with self.subTest(name=name):
                self.assertEqual(self.post(name, body).status_code, code)
        self.assertEqual(before, hashlib.sha256(self.database.read_bytes()).hexdigest())
        self.assertFalse(self.service.directory.exists())

    def test_independent_auth_origin_and_library_binding(self):
        for changes, code in [({"Authorization": "Bearer read-test"}, 401), ({"Origin": "https://example.com"}, 403),
                              ({"X-Knowledge-Library": "wrong"}, 409), ({"X-Knowledge-Intent": ""}, 403)]:
            self.assertEqual(self.post(headers={**self.headers, **changes}).status_code, code)
        self.assertEqual(self.store.page("sources", 20, 0)["total"], 0)

    def test_readonly_service_exposes_disabled_capability(self):
        app = FastAPI()
        add_import_routes(app, self.store, "read-test")
        with TestClient(app) as client:
            response = client.get("/v1/workbench/imports/capabilities", headers={"Authorization": "Bearer read-test"})
            self.assertFalse(response.json()["enabled"])
            self.assertEqual(client.post("/v1/workbench/imports?filename=a.md", headers=self.headers, content=b"text").status_code, 403)
        self.assertFalse(self.service.directory.exists())

    def test_query_whitelist_and_capability_auth(self):
        self.assertEqual(self.client.get("/v1/workbench/imports/capabilities").status_code, 401)
        path = "/v1/workbench/imports?filename=a.md&database=elsewhere.db"
        self.assertEqual(self.client.post(path, headers=self.headers, content=b"text").status_code, 400)
        self.assertEqual(self.client.post(path.replace("database=elsewhere.db", "filename=b.md"), headers=self.headers, content=b"text").status_code, 400)

    def test_database_replacement_and_busy_are_rejected(self):
        self.service.lock.acquire()
        try: self.assertEqual(self.post().status_code, 409)
        finally: self.service.lock.release()
        self.engine.dispose()
        old = self.database.with_suffix(".old")
        self.database.rename(old)
        self.database.write_bytes(old.read_bytes())
        self.assertEqual(self.post().status_code, 409)
        self.assertFalse(self.service.directory.exists())

    def test_chunked_upload_is_bounded(self):
        response = self.client.post("/v1/workbench/imports?filename=a.md", headers=self.headers,
                                    content=iter([b"x" * (MAX_BYTES // 2), b"y" * (MAX_BYTES // 2 + 1)]))
        self.assertEqual(response.status_code, 413)
        self.assertFalse(self.service.directory.exists())

    def test_failed_storage_cleanup_releases_import_lock(self):
        with patch("import_service.os.replace", side_effect=OSError("replace failed")), \
                patch("import_service.Path.unlink", side_effect=OSError("cleanup failed")):
            with self.assertRaises(LibraryError) as failure:
                self.service.import_file("storage.md", b"knowledge storage failure")
        self.assertEqual(failure.exception.code, "import_result_unconfirmed")
        self.assertFalse(self.service.lock.locked())
        self.assertEqual(self.post().status_code, 200)


if __name__ == "__main__":
    unittest.main()
