"""合成协议记录仅验证校验器，不是实际客户端验收记录。"""
import hashlib
import json
import unittest
from copy import deepcopy
from client_receipts import compare_receipts

class ReceiptTests(unittest.TestCase):
    def setUp(self):
        self.identifier = '01700000-0000-4000-8000-000000000001'
        self.expected = {'taskId':self.identifier, 'taskRevision':2, 'libraryId':'a'*64, 'handoffSha256':'b'*64,
                         'document':{'id':self.identifier, 'sourceId':self.identifier,'checksum':'c'*64}}
        self.evidence = dict(unit_id=self.identifier,lineage_id=self.identifier,document_id=self.identifier,source_id=self.identifier,
                             start_char=0,end_char=3,text='原文😀',content_hash=hashlib.sha256('原文😀'.encode()).hexdigest(),
                             document_checksum='c'*64,revision_ids=[self.identifier])
        search = dict(mode='lexical',include_stale=False,evaluated_at='2026-12-14T00:00:00Z',top_k=5,candidate_limit=10,rrf_k=60,
                      hits=[{**self.evidence,'status':'active','score':1.0,'lexical_rank':1,'lexical_score':1.0}])
        self.events = []
        for index,(name,args,result) in enumerate([('get_task_handoff',{'task_id':self.identifier,'revision':2},self.expected),
                  ('search',{'query':'任务','source_id':self.identifier},search), ('get_evidence',{'unit_id':self.identifier},self.evidence)]):
            self.events += [{'type':'assistant','message':{'content':[{'type':'tool_use','name':'mcp__knowledge__'+name,'id':str(index),'input':args}]}},
                            {'type':'user','message':{'content':[{'type':'tool_result','tool_use_id':str(index),'content':json.dumps(result,ensure_ascii=False)}]}}]
    def raw(self, events=None): return ('\n'.join(json.dumps(e,ensure_ascii=False) for e in (events if events is not None else self.events))).encode()
    def test_matching_traces_keep_provenance_pending_and_no_body_in_receipt(self):
        result=compare_receipts(self.raw(),self.raw(),{'cursor':'fixture','claude-code':'fixture'},self.expected)
        self.assertEqual(result['validationStatus'],'matched'); self.assertFalse(result['clientVerified']); self.assertTrue(result['provenanceReviewRequired'])
        self.assertNotIn('原文😀',json.dumps(result,ensure_ascii=False))
    def test_final_self_report_missing_pairs_and_version_tampering_rejected(self):
        for events in [[{'type':'result','result':'全部通过'}], self.events[:-1], self.events+[self.events[0]]]:
            with self.assertRaises(ValueError): compare_receipts(self.raw(events),self.raw(),{'cursor':'fixture','claude-code':'fixture'},self.expected)
        changed=deepcopy(self.events); changed[0]['message']['content'][0]['input']['revision']=1
        with self.assertRaises(ValueError): compare_receipts(self.raw(changed),self.raw(),{'cursor':'fixture','claude-code':'fixture'},self.expected)
    def test_evidence_checksum_and_exact_hash_tampering_rejected(self):
        for key,new in [('document_checksum','d'*64),('text','伪造😀')]:
            changed=deepcopy(self.events); evidence={**self.evidence,key:new}; changed[-1]['message']['content'][0]['content']=json.dumps(evidence)
            with self.assertRaises(ValueError): compare_receipts(self.raw(changed),self.raw(),{'cursor':'fixture','claude-code':'fixture'},self.expected)

if __name__ == '__main__': unittest.main()
