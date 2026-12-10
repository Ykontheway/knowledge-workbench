"""D9 真实更新、回退、lineage、分页及只读身份约束。"""
import hashlib
import unittest
from urllib.parse import urlencode
from uuid import UUID, uuid4
from unittest.mock import patch
import test_import
from history_routes import add_history_routes
from evidence_routes import add_evidence_routes

class HistoryTests(unittest.TestCase):
    def setUp(self):
        test_import.ImportTests.setUp(self)
        add_history_routes(self.app, self.store, self.service.library, "read-test")
        add_evidence_routes(self.app, self.store, self.service.library, "read-test")
        self.read_headers = {"Authorization": "Bearer read-test"}
    def tearDown(self): test_import.ImportTests.tearDown(self)
    def imported(self, text="# 手册\n\nknowledge 旧版本。\n\n## 删除段落\n\n旧内容。\n", name="手册.md"):
        return self.service.import_file(name, text.encode())["document"]
    def path(self, doc, **changes):
        return f'/v1/workbench/history/{doc["id"]}?' + urlencode({"checksum":doc["checksum"],"library_id":self.store.library_id,"resource":"versions","limit":20,"offset":0,**changes})
    def read(self, doc, **changes): return self.client.get(self.path(doc,**changes),headers=self.read_headers)
    def test_update_preserves_old_evidence_and_marks_current(self):
        old=self.imported(); old_unit=self.read(old,resource="units").json()["items"][0]
        new=self.imported("# 手册\n\nknowledge 新版本。\n")
        before=hashlib.sha256(self.database.read_bytes()).hexdigest()
        response=self.read(old); data=response.json(); self.assertEqual(response.status_code,200,data)
        self.assertEqual(data["headDocumentId"],new["id"]); self.assertEqual(data["relation"],"historical")
        self.assertEqual([i["relation"] for i in data["items"]],["historical","current"])
        lineage=self.read(old,resource="lineage",lineage_id=old_unit["lineageId"]).json()
        self.assertEqual(lineage["total"],2); self.assertEqual([i["status"] for i in lineage["items"]],["superseded","active"])
        evidence=self.client.get(f'/v1/workbench/evidence/{old_unit["unitId"]}?'+urlencode({"document_id":old["id"],"checksum":old["checksum"],"library_id":self.store.library_id}),headers=self.read_headers).json()
        self.assertIn("旧版本",evidence["evidence"]["text"]); self.assertNotIn("新版本",evidence["evidence"]["text"])
        self.assertEqual(before,hashlib.sha256(self.database.read_bytes()).hexdigest()); self.assertEqual(response.headers["cache-control"],"no-store")
    def test_revert_head_is_older_import_not_latest(self):
        old=self.imported(); new=self.imported("# 手册\n\nknowledge 新版本。\n"); restored=self.imported()
        self.assertTrue(restored["reverted"]); data=self.read(new).json()
        self.assertEqual(data["headDocumentId"],old["id"]); self.assertTrue(data["headReverted"])
        self.assertEqual([i["relation"] for i in data["items"]],["current","historical"])
        self.assertEqual(data["total"],2); self.assertEqual(self.read(old).json()["relation"],"current")
    def test_stale_current_is_distinct_from_historical_deleted(self):
        old=self.imported(); new=self.imported("# 手册\n\nknowledge 新版本。\n")
        units=self.read(new,resource="units").json()["items"]
        self.service.library.lifecycle.mark_stale(UUID(units[0]["unitId"]),reason="需要核对")
        current=self.read(new,resource="units").json()["items"][0]
        self.assertEqual((current["relation"],current["status"]),("current","stale"))
        removed=self.read(old,resource="units").json()["items"][1]
        self.assertEqual((removed["relation"],removed["status"]),("historical","deleted"))
    def test_cached_status_not_used_for_head_or_lineage_status(self):
        old=self.imported(); self.imported("# 手册\n\nknowledge 新版本。\n")
        with self.engine.begin() as c: c.exec_driver_sql("UPDATE knowledge_units SET status='active' WHERE document_id=?",(UUID(old["id"]).hex,))
        self.assertEqual(self.read(old,resource="units").json()["items"][0]["status"],"superseded")
    def test_implicit_publications_compatible_without_backfill(self):
        old=self.imported(); new=self.imported("# 手册\n\nknowledge 新版本。\n")
        with self.engine.begin() as c: c.exec_driver_sql("DELETE FROM revisions WHERE entity_type='source' AND entity_id=?",(UUID(old["sourceId"]).hex,))
        before=hashlib.sha256(self.database.read_bytes()).hexdigest()
        self.assertEqual(self.read(old).json()["headDocumentId"],new["id"])
        self.assertEqual(before,hashlib.sha256(self.database.read_bytes()).hexdigest())
    def test_pagination_empty_and_lineage_source_binding(self):
        old=self.imported(); self.imported("# 手册\n\nknowledge 新版本。\n")
        page=self.read(old,limit=1,offset=1).json(); self.assertEqual((page["total"],len(page["items"])),(2,1))
        self.assertEqual(self.read(old,offset=100).json()["items"],[])
        other=self.imported(name="其他.md"); line=self.read(other,resource="units").json()["items"][0]["lineageId"]
        self.assertEqual(self.read(old,resource="lineage",lineage_id=line).status_code,409)
        self.assertEqual(self.read(old,resource="lineage",lineage_id=str(uuid4())).status_code,404)
    def test_auth_reference_limits_methods_and_body(self):
        doc=self.imported()
        self.assertEqual(self.client.get(self.path(doc)).status_code,401)
        self.assertEqual(self.client.post(self.path(doc),headers=self.read_headers).status_code,405)
        for change,status in [({"checksum":"0"*64},409),({"library_id":"b"*64},409),({"database":"private"},400),({"limit":101},400),({"offset":-1},400),({"limit":"01"},400),({"resource":"lineage"},400)]:
            self.assertEqual(self.read(doc,**change).status_code,status,change)
        self.assertEqual(self.client.get(self.path(doc)+"&limit=1",headers=self.read_headers).status_code,400)
        self.assertEqual(self.client.request("GET",self.path(doc),content="body",headers=self.read_headers).status_code,400)
        self.assertEqual(self.read({**doc,"id":str(uuid4())}).status_code,404)
    def test_replaced_database_and_output_bound(self):
        doc=self.imported()
        with patch("history_routes.MAX_HISTORY_BYTES",10): self.assertEqual(self.read(doc).status_code,413)
        self.engine.dispose(); other=self.database.with_name("new.db"); other.write_bytes(self.database.read_bytes()); other.replace(self.database)
        self.assertEqual(self.read(doc).status_code,409)

if __name__ == "__main__": unittest.main()
