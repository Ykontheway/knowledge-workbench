"""D10 真实差异方向、缺失版本、原文定位、只读与引用约束。"""
import hashlib
import unittest
from urllib.parse import urlencode
from uuid import UUID, uuid4
from unittest.mock import patch
import test_import
from diff_routes import add_diff_routes

class DiffTests(unittest.TestCase):
    def setUp(self):
        test_import.ImportTests.setUp(self)
        add_diff_routes(self.app,self.store,self.service.library,"read-test")
        self.read_headers={"Authorization":"Bearer read-test"}
    def tearDown(self):test_import.ImportTests.tearDown(self)
    def imported(self,text,name="手册.md"):
        return self.service.import_file(name,text.encode())["document"]
    def pair(self):
        old=self.imported("# 手册\n\nknowledge oldmarker 中文🧪。\n\n## 保持\n\n原文保持。\n\n## 删除\n\n只在旧版中保存。\n")
        new=self.imported("# 手册\n\nknowledge newmarker 中文🧪。\n\n## 保持\n\n原文保持。\n\n## 新增\n\n只在新版中保存，新增独立内容。\n")
        return old,new
    def path(self,old,new,**changes):
        return f'/v1/workbench/diff/{new["id"]}?'+urlencode({"old_document_id":old["id"],"old_checksum":old["checksum"],"new_checksum":new["checksum"],"library_id":self.store.library_id,"limit":10,"offset":0,**changes})
    def read(self,old,new,**changes):return self.client.get(self.path(old,new,**changes),headers=self.read_headers)
    def test_real_changed_text_unicode_and_readonly(self):
        old,new=self.pair();before=hashlib.sha256(self.database.read_bytes()).hexdigest();response=self.read(old,new);data=response.json()
        self.assertEqual(response.status_code,200,data);self.assertEqual(data["oldDocument"]["id"],old["id"]);self.assertEqual(data["newDocument"]["id"],new["id"])
        modified=next(c for c in data["items"] if c["kind"]=="modified")
        self.assertIn("oldmarker",modified["old"]["text"]);self.assertIn("newmarker",modified["new"]["text"])
        for item in data["items"]:
            for side in (item["old"],item["new"]):
                if side:
                    self.assertEqual(side["contentHash"],hashlib.sha256(side["text"].encode()).hexdigest());self.assertEqual(len(side["text"]),side["endChar"]-side["startChar"])
        self.assertEqual(data["total"],sum(data["counts"].values()));self.assertEqual(before,hashlib.sha256(self.database.read_bytes()).hexdigest());self.assertEqual(response.headers["cache-control"],"no-store")
    def test_added_removed_and_swapped_direction(self):
        old=self.imported("# 保留\n\n保持此段不变。\n\n## 删除\n\n旧版独有的段落。\n")
        new=self.imported("# 保留\n\n保持此段不变。\n\n## 新增主题\n\n全新主题的独立知识内容。\n")
        forward=self.read(old,new).json();backward=self.read(new,old).json()
        self.assertGreater(forward["counts"]["added"],0);self.assertGreater(forward["counts"]["removed"],0)
        self.assertEqual(forward["counts"]["added"],backward["counts"]["removed"])
        for c in forward["items"]:
            if c["kind"]=="added":self.assertIsNone(c["old"])
            if c["kind"]=="removed":self.assertIsNone(c["new"])
    def test_no_changes_same_version_and_pagination(self):
        old,new=self.pair();same=self.read(old,old).json()
        self.assertEqual(same["counts"]["unchanged"],same["total"])
        first=self.read(old,new,limit=1).json();second=self.read(old,new,limit=1,offset=1).json()
        self.assertEqual((first["total"],len(first["items"])),(second["total"],1));self.assertNotEqual(first["items"][0]["lineageId"],second["items"][0]["lineageId"])
        self.assertEqual(self.read(old,new,offset=100).json()["items"],[])
    def test_fixed_pair_after_new_import_and_revert(self):
        old,new=self.pair();before=self.read(old,new).json()
        self.imported("# 手册\n\nknowledge a later version。\n")
        self.imported("# 手册\n\nknowledge oldmarker 中文🧪。\n\n## 保持\n\n原文保持。\n\n## 删除\n\n只在旧版中保存。\n")
        after=self.read(old,new).json();self.assertEqual(before["items"],after["items"]);self.assertEqual(before["counts"],after["counts"])
    def test_missing_version_checksum_library_and_source(self):
        old,new=self.pair()
        self.assertEqual(self.read(old,{**new,"id":str(uuid4())}).status_code,404)
        self.assertEqual(self.read({**old,"id":str(uuid4())},new).status_code,404)
        for change in [{"old_checksum":"0"*64},{"new_checksum":"0"*64},{"library_id":"b"*64}]:self.assertEqual(self.read(old,new,**change).status_code,409)
        other=self.imported("# 其他来源\n\n其他内容。\n","其他.md");self.assertEqual(self.read(other,new).status_code,409)
    def test_bounded_output_units_and_similarity_work(self):
        old,new=self.pair()
        for name,value in [("MAX_DIFF_BYTES",10),("MAX_DIFF_UNITS",1),("MAX_COMPARE_WORK",1)]:
            with patch("diff_routes."+name,value):self.assertEqual(self.read(old,new).status_code,413)
    def test_auth_methods_duplicate_controls_and_body(self):
        old,new=self.pair();path=self.path(old,new)
        self.assertEqual(self.client.get(path).status_code,401);self.assertEqual(self.client.post(path,headers=self.read_headers).status_code,405)
        for change in [{"database":"private"},{"limit":101},{"offset":-1},{"limit":"01"}]:self.assertEqual(self.read(old,new,**change).status_code,400)
        self.assertEqual(self.client.get(path+"&limit=1",headers=self.read_headers).status_code,400)
        self.assertEqual(self.client.request("GET",path,content="body",headers=self.read_headers).status_code,400)
    def test_replaced_database_and_tampered_lineage(self):
        old,new=self.pair()
        with self.engine.begin() as c:c.exec_driver_sql("UPDATE knowledge_units SET lineage_id=? WHERE document_id=?",(uuid4().hex,UUID(new["id"]).hex))
        self.assertEqual(self.read(old,new).status_code,409)
        self.engine.dispose();other=self.database.with_name("new.db");other.write_bytes(self.database.read_bytes());other.replace(self.database)
        self.assertEqual(self.read(old,new).status_code,409)

if __name__=="__main__":unittest.main()
