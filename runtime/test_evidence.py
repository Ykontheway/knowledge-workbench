"""D7 固定版本的真实证据、只读、完整性与库绑定验收。"""
import hashlib
import unittest
from contextlib import closing
from urllib.parse import urlencode
from uuid import uuid4
from unittest.mock import patch
import test_import
from evidence_routes import add_evidence_routes


class EvidenceTests(unittest.TestCase):
    def setUp(self):
        test_import.ImportTests.setUp(self)
        add_evidence_routes(self.app, self.store, self.service.library, "read-test")
        self.read_headers = {"Authorization": "Bearer read-test"}

    def tearDown(self):
        test_import.ImportTests.tearDown(self)

    def hit(self, content="# 证据\n\nknowledge 中文🧪原文。\n", name="证据 中文.md"):
        self.service.import_file(name, content.encode())
        return self.service.library.search("knowledge").hits[0]

    def path(self, hit, **changes):
        values = {"document_id": str(hit.document.id), "checksum": hit.document.checksum, "library_id": self.store.library_id, **changes}
        return f"/v1/workbench/evidence/{hit.unit.id}?{urlencode(values)}"

    def read(self, hit, **changes):
        return self.client.get(self.path(hit, **changes), headers=self.read_headers)

    def test_full_unicode_evidence_is_readonly_and_anchored(self):
        hit = self.hit("# 证据\n\nknowledge " + "中文🧪" * 600 + "\n")
        before = hashlib.sha256(self.database.read_bytes()).hexdigest()
        response = self.read(hit); data = response.json(); evidence = data["evidence"]
        self.assertEqual(response.status_code, 200, data)
        self.assertEqual(evidence["text"], hit.unit.text); self.assertGreater(len(evidence["text"]), 1200)
        self.assertEqual(evidence["end_char"] - evidence["start_char"], len(evidence["text"]))
        self.assertEqual(evidence["content_hash"], hashlib.sha256(evidence["text"].encode()).hexdigest())
        self.assertTrue(evidence["revision_ids"]); self.assertEqual(evidence["document_checksum"], hit.document.checksum)
        self.assertEqual(data["document"]["sourceId"], str(hit.source.id)); self.assertEqual(data["library"]["id"], self.store.library_id)
        self.assertEqual(before, hashlib.sha256(self.database.read_bytes()).hexdigest())
        self.assertEqual(response.headers["cache-control"], "no-store")

    def test_old_reference_reads_exact_version_after_update(self):
        old = self.hit("# 证据\n\nknowledge oldmarker 中文旧版。\n")
        self.hit("# 证据\n\nknowledge newmarker 中文新版。\n")
        self.assertEqual(self.service.library.search("oldmarker").hits, ())
        data = self.read(old).json()
        self.assertEqual(data["evidence"]["text"], old.unit.text)
        self.assertEqual(data["document"]["id"], str(old.document.id))
        self.assertNotIn("newmarker", data["evidence"]["text"])

    def test_changed_lifecycle_is_shown_without_blocking_evidence(self):
        hit = self.hit()
        self.service.library.lifecycle.mark_stale(hit.unit.id, reason="过期验证")
        data = self.read(hit).json()
        self.assertEqual(data["unitStatus"], "stale"); self.assertEqual(data["evidence"]["text"], hit.unit.text)

    def test_mismatched_reference_and_invalid_controls_are_rejected(self):
        hit = self.hit()
        for changes, status in (({"document_id": str(uuid4())}, 409), ({"checksum": "0" * 64}, 409),
                                ({"library_id": "b" * 64}, 409), ({"database": "private.db"}, 400), ({"document_id": "bad"}, 400)):
            self.assertEqual(self.read(hit, **changes).status_code, status)
        self.assertEqual(self.client.get(self.path(hit) + "&checksum=" + hit.document.checksum, headers=self.read_headers).status_code, 400)
        self.assertEqual(self.client.get(self.path(hit)).status_code, 401)
        self.assertEqual(self.client.post(self.path(hit), headers=self.read_headers).status_code, 405)
        self.assertEqual(self.client.request("GET", self.path(hit), content="body", headers=self.read_headers).status_code, 400)

    def test_unavailable_unit_has_no_fallback(self):
        hit = self.hit(); path = self.path(hit).replace(str(hit.unit.id), str(uuid4()))
        response = self.client.get(path, headers=self.read_headers)
        self.assertEqual(response.status_code, 404); self.assertNotIn("evidence", response.json())

    def test_modified_text_fails_revision_integrity_without_leaking(self):
        hit = self.hit()
        with closing(self.store.connect()) as connection:
            # 只读连接实际禁止写入。
            with self.assertRaises(Exception): connection.execute("UPDATE knowledge_units SET text='bad'")
        with self.engine.begin() as connection:
            connection.exec_driver_sql("UPDATE knowledge_units SET text=? WHERE id=?", (hit.unit.text.replace("中文", "秘密"), hit.unit.id.hex))
        response = self.read(hit)
        self.assertEqual(response.status_code, 409); self.assertNotIn("秘密", response.text); self.assertNotIn("read-test", response.text)

    def test_replaced_database_rejects_old_library_identity(self):
        hit = self.hit(); self.engine.dispose()
        other = self.database.with_name("replacement.db")
        other.write_bytes(self.database.read_bytes()); other.replace(self.database)
        self.assertEqual(self.read(hit).status_code, 409)

    def test_oversized_evidence_is_error_not_truncation(self):
        hit = self.hit()
        with patch("evidence_routes.MAX_EVIDENCE_BYTES", 10):
            response = self.read(hit)
        self.assertEqual(response.status_code, 413); self.assertNotIn("evidence", response.json())


if __name__ == "__main__": unittest.main()
