"""D8 真实文档原文、缺失内容、历史版本、只读和引用绑定。"""
import hashlib
import unittest
from urllib.parse import urlencode
from uuid import uuid4
from unittest.mock import patch
import test_import
from document_routes import add_document_routes

class DocumentTests(unittest.TestCase):
    def setUp(self):
        test_import.ImportTests.setUp(self)
        add_document_routes(self.app, self.store, self.service.library, "read-test")
        self.read_headers = {"Authorization": "Bearer read-test"}
    def tearDown(self): test_import.ImportTests.tearDown(self)
    def imported(self, content="# 中文\n\nknowledge 中文🧪。\n\n## 第二段\n\n完整内容。\n", name="文档 中文.md"):
        return self.service.import_file(name, content.encode())["document"]
    def path(self, document, **changes):
        return f'/v1/workbench/documents/{document["id"]}?' + urlencode({"checksum": document["checksum"], "library_id": self.store.library_id, **changes})
    def read(self, document, **changes): return self.client.get(self.path(document, **changes), headers=self.read_headers)
    def test_full_document_unicode_source_and_readonly(self):
        content="# 中文\n\nknowledge 中文🧪。\n\n## 第二段\n\n完整内容。\n"; doc=self.imported(content)
        before=hashlib.sha256(self.database.read_bytes()).hexdigest(); response=self.read(doc); data=response.json()
        self.assertEqual(response.status_code,200,data); self.assertEqual(data["content"]["text"],content)
        self.assertEqual(data["content"]["charCount"],len(content)); self.assertEqual(data["source"]["id"],doc["sourceId"])
        self.assertEqual(data["document"]["checksum"],hashlib.sha256(content.encode()).hexdigest())
        self.assertEqual(before,hashlib.sha256(self.database.read_bytes()).hexdigest()); self.assertEqual(response.headers["cache-control"],"no-store")
    def test_original_document_after_update_does_not_read_current_file(self):
        old=self.imported("# 旧版\n\nknowledge oldmarker。\n"); self.imported("# 新版\n\nknowledge newmarker。\n")
        data=self.read(old).json(); self.assertIn("oldmarker",data["content"]["text"]); self.assertNotIn("newmarker",data["content"]["text"])
        self.assertEqual(data["source"]["versionCount"],2)
    def test_plain_text_normalized_bom_crlf(self):
        doc=self.imported("\ufeff中文\r\n\r\nknowledge 文本🧪\r\n", "中文.txt")
        data=self.read(doc).json(); self.assertEqual(data["content"]["text"],"中文\n\nknowledge 文本🧪\n")
    def test_missing_trailing_whitespace_not_fabricated(self):
        doc=self.imported("knowledge 文本\n\n   \n", "末尾.txt")
        data=self.read(doc).json(); self.assertEqual(data["content"]["status"],"unavailable"); self.assertIsNone(data["content"]["text"])
    def test_tampered_or_gapped_text_cannot_be_full_content(self):
        doc=self.imported()
        with self.engine.begin() as connection:
            connection.exec_driver_sql("UPDATE knowledge_units SET text=replace(text,'中文','秘密') WHERE document_id=?",(doc["id"].replace("-",""),))
        data=self.read(doc).json(); self.assertEqual(data["content"]["status"],"unavailable"); self.assertNotIn("秘密",str(data))
    def test_reference_auth_methods_and_extra_controls(self):
        doc=self.imported()
        for changes,status in [({"checksum":"0"*64},409),({"library_id":"b"*64},409),({"database":"secret.db"},400)]: self.assertEqual(self.read(doc,**changes).status_code,status)
        self.assertEqual(self.client.get(self.path(doc)).status_code,401)
        self.assertEqual(self.client.post(self.path(doc),headers=self.read_headers).status_code,405)
        self.assertEqual(self.client.get(self.path(doc)+"&checksum="+doc["checksum"],headers=self.read_headers).status_code,400)
        self.assertEqual(self.client.request("GET",self.path(doc),content="body",headers=self.read_headers).status_code,400)
        self.assertEqual(self.read({**doc,"id":str(uuid4())}).status_code,404)
    def test_replaced_database(self):
        doc=self.imported(); self.engine.dispose(); other=self.database.with_name("new.db"); other.write_bytes(self.database.read_bytes()); other.replace(self.database)
        self.assertEqual(self.read(doc).status_code,409)
    def test_size_limit_no_partial_full_content(self):
        doc=self.imported()
        with patch("document_routes.MAX_DOCUMENT_BYTES",10): self.assertEqual(self.read(doc).status_code,413)

if __name__ == "__main__": unittest.main()
