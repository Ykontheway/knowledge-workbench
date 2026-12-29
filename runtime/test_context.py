"""D11 真实上下文、预算、固定证据、只读及请求边界。"""
import hashlib
import unittest
from datetime import datetime
from unittest.mock import patch
from uuid import UUID
import test_search
from context_routes import add_context_routes


class ContextTests(unittest.TestCase):
    def setUp(self):
        test_search.SearchTests.setUp(self)
        add_context_routes(self.app, self.store, self.reader, "read-test", "http://127.0.0.1:5173")
        self.context_headers = {**self.search_headers, "X-Knowledge-Intent": "knowledge-context"}

    def tearDown(self):
        test_search.SearchTests.tearDown(self)

    def context(self, query="knowledge", chars=8000, units=5):
        return self.client.post("/v1/workbench/context", json={"query": query, "maxChars": chars, "maxUnits": units}, headers=self.context_headers)

    def test_exact_upstream_context_unicode_and_fixed_anchors(self):
        doc = self.service.import_file("中文.md", "# 资料\n\nknowledge 中文🧪原文<script>。\n".encode())["document"]
        before = hashlib.sha256(self.database.read_bytes()).hexdigest()
        response = self.context(); data = response.json()
        self.assertEqual(response.status_code, 200, data)
        upstream = self.reader.build_context("knowledge", top_k=5, max_chars=8000, max_units=5, at=datetime.fromisoformat(data["packet"]["evaluated_at"]))
        self.assertEqual(data["packet"], upstream.model_dump(mode="json"))
        block = data["packet"]["blocks"][0]
        self.assertEqual(block["citation"]["document_id"], doc["id"])
        self.assertEqual(block["document_checksum"], doc["checksum"])
        self.assertIn("中文🧪", block["citation"]["quote"])
        self.assertEqual(data["anchors"][0]["contentHash"], hashlib.sha256(block["citation"]["quote"].encode()).hexdigest())
        self.assertEqual(before, hashlib.sha256(self.database.read_bytes()).hexdigest())
        self.assertEqual(response.headers["cache-control"], "no-store")

    def test_budget_and_unit_limits_keep_whole_evidence(self):
        self.service.import_file("budget.md", b"# A\n\nknowledge one\n\n## B\n\nknowledge two\n")
        for chars in (0, 50):
            data = self.context(chars=chars).json()
            self.assertEqual(data["packet"]["context_text"], "")
            self.assertTrue(data["packet"]["skipped"])
            self.assertTrue(all(s["reason"] == "budget" for s in data["packet"]["skipped"]))
        data = self.context(units=1).json()
        self.assertEqual(len(data["packet"]["blocks"]), 1)
        self.assertTrue(any(s["reason"] == "max_units" for s in data["packet"]["skipped"]))

    def test_no_match_is_success_without_skipped_candidates(self):
        response = self.context("nohitunique")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["packet"]["blocks"], [])
        self.assertEqual(response.json()["packet"]["skipped"], [])

    def test_new_head_and_stale_are_excluded_old_evidence_survives(self):
        self.service.import_file("version.md", b"knowledge oldunique")
        old = self.context().json()["packet"]["blocks"][0]
        self.service.import_file("version.md", b"knowledge newunique")
        self.assertEqual(self.context("oldunique").json()["packet"]["blocks"], [])
        block = self.context("newunique").json()["packet"]["blocks"][0]
        self.service.library.lifecycle.mark_stale(UUID(block["citation"]["knowledge_unit_id"]), reason="test")
        self.assertEqual(self.context("newunique").json()["packet"]["blocks"], [])
        from knowledge.api.management_service import ManagementService
        self.assertEqual(ManagementService(self.reader).evidence(UUID(old["citation"]["knowledge_unit_id"])).text, old["citation"]["quote"])

    def test_invalid_parameters_and_extra_controls(self):
        for chars, units in ((-1,5),(16001,5),(True,5),(1.5,5),(8000,0),(8000,6),(8000,False)):
            self.assertEqual(self.context(chars=chars, units=units).status_code, 400)
        for q in ("", "x\x00", "x" * 2001, None):
            self.assertEqual(self.context(q).status_code, 400)
        for extra in ("mode", "max_tokens", "include_stale", "database", "source_id"):
            response = self.client.post("/v1/workbench/context", json={"query":"x", "maxChars":8000, "maxUnits":5, extra:True}, headers=self.context_headers)
            self.assertEqual(response.status_code, 400)
        self.assertEqual(self.client.post("/v1/workbench/context", content='{"query":"x","maxChars":1,"maxChars":2,"maxUnits":5}', headers=self.context_headers).status_code, 400)
        self.assertEqual(self.client.post("/v1/workbench/context", content=b'x' * 8193, headers=self.context_headers).status_code, 413)

    def test_authorization_origin_and_binding(self):
        body = {"query":"x", "maxChars":8000, "maxUnits":5}
        for headers, status in (({},401),({**self.context_headers,"Origin":"https://other.example"},403),({**self.context_headers,"X-Knowledge-Library":"b"*64},409)):
            self.assertEqual(self.client.post("/v1/workbench/context", json=body, headers=headers).status_code,status)
        self.assertEqual(self.client.get("/v1/workbench/context", headers=self.context_headers).status_code,405)
        self.assertEqual(self.client.post("/v1/workbench/context?database=x", json=body, headers=self.context_headers).status_code,400)

    def test_errors_do_not_leak_or_report_empty_success(self):
        with patch.object(self.reader,"build_context",side_effect=RuntimeError("read-test private quote")):
            response = self.context()
        self.assertEqual(response.status_code,503)
        self.assertNotIn("packet",response.json()); self.assertNotIn("read-test",response.text); self.assertNotIn("private quote",response.text)

    def test_database_replacement_rejected(self):
        self.read_engine.dispose(); self.engine.dispose()
        other = self.database.with_name("replacement.db"); other.write_bytes(self.database.read_bytes()); other.replace(self.database)
        self.assertEqual(self.context().status_code,409)


if __name__ == "__main__": unittest.main()
