"""D14—D17 隔离任务、真实 MCP 子进程和两端记录校验。"""
import hashlib
import unittest
from contextlib import closing
from unittest.mock import patch
from uuid import uuid4, UUID
import test_tasks
from import_jobs import ImportJobs
from task_store import TaskStore
from task_contract import handoff_markdown
from client_config import client_configs
from mcp_bridge import handoff_data
from mcp_probe import McpProbe
from tool_routes import add_tool_routes
from library_store import LibraryError


class HandoffToolsTests(unittest.TestCase):
    setUp = test_tasks.TaskTests.setUp
    tearDown = test_tasks.TaskTests.tearDown
    post = test_tasks.TaskTests.post

    def extra(self):
        return {**self.value, 'decisions': [{'id': str(uuid4()), 'text': '保留候选 `围栏` 😀', 'status': 'candidate'},
                                          {'id': str(uuid4()), 'text': '使用只读工具', 'status': 'confirmed'}],
                'handoff': {'summary': '<script>原文</script>\r\n```\n摘要', 'todos': ['核对当前版本', '继续下一项任务']}}

    def test_notes_restart_legacy_and_versioned_export(self):
        legacy = self.post().json()
        self.assertEqual(legacy['decisions'], []); self.assertEqual(legacy['handoff']['todos'], [])
        value = self.extra(); saved = self.post(1, value).json()
        self.assertEqual(saved['decisions'], value['decisions']); self.assertEqual(saved['revision'], 2)
        self.jobs.close(); self.jobs = ImportJobs(self.store, self.service)
        self.tasks = TaskStore(self.jobs); resumed = self.tasks.get(self.identifier)
        self.assertEqual(resumed, saved)
        text = handoff_markdown(resumed)
        for expected in ['任务版本：2', saved['document']['checksum'], '候选决策（尚未确认）', '已确认决策', *value['handoff']['todos'], value['handoff']['summary']]: self.assertIn(expected, text)
        content = (self.tasks.directory / (self.identifier + '.md')).read_bytes()
        self.assertIn(value['handoff']['summary'].encode(), content)
        self.assertNotIn('decisions', self.tasks.page()['items'][0])

    def test_invalid_notes_not_persisted(self):
        value = self.extra()
        cases = [{**value, 'handoff': {'summary': '', 'todos': ['']}}, {**value, 'decisions': value['decisions'] * 2},
                 {**value, 'decisions': [{**value['decisions'][0], 'status': 'auto'}]}, {**value, 'handoff': None},
                 {**self.value, 'decisions': []}]
        for case in cases: self.assertEqual(self.post(value=case).status_code, 400)
        self.assertEqual(self.tasks.page()['total'], 0)

    def test_fixed_configs_preserve_venv_executable(self):
        executable = str(self.database.parent / 'venv with space' / 'bin' / 'python')
        with patch('client_config.sys.executable', executable):
            result = client_configs(self.store)
        for item in result['clients']:
            config = item['config']['mcpServers']['knowledge']
            self.assertEqual(config['command'], executable)
            self.assertEqual(config['args'][-5:], ['--mcp', '--database', str(self.store.path), '--library-id', self.store.library_id])
            self.assertNotIn('env', config)
        self.assertEqual([c['filename'] for c in result['clients']], ['.cursor/mcp.json', '.mcp.json'])

    def test_real_stdio_task_evidence_and_readonly(self):
        saved = self.post(value=self.extra()).json()
        before = {p: hashlib.sha256(p.read_bytes()).hexdigest() for p in [self.database, self.tasks.path]}
        report = McpProbe(self.tasks).run('taskcrosssession', saved['id'], saved['revision'])
        self.assertEqual(report['status'], 'passed', report)
        self.assertFalse(report['clientVerified']); self.assertEqual(len(report['tools']), 6)
        self.assertGreater(report['hitCount'], 0); self.assertIn('get_evidence', report['checks'])
        self.assertEqual(report['task']['document'], saved['document'])
        self.assertEqual(before, {p: hashlib.sha256(p.read_bytes()).hexdigest() for p in before})
        with self.assertRaises(LibraryError): handoff_data(self.tasks, saved['id'], True)
        with self.assertRaises(LibraryError): handoff_data(self.tasks, saved['id'], 2)
        with closing(self.store.connect()) as db: self.assertEqual(db.execute('SELECT count(*) FROM documents').fetchone()[0], 1)

    def test_changed_document_anchor_and_probe_busy(self):
        saved = self.post().json()
        with closing(self.service.engine.connect()) as db:
            from sqlalchemy import text
            db.execute(text('UPDATE documents SET checksum=:sha WHERE id=:id'), {'sha': '0'*64, 'id': UUID(saved['document']['id']).hex}); db.commit()
        with self.assertRaises(LibraryError) as failure: handoff_data(self.tasks, saved['id'], 1)
        self.assertEqual(failure.exception.code, 'task_document_changed')
        probe = McpProbe(self.tasks); probe.lock.acquire()
        try:
            with self.assertRaises(LibraryError): probe.run('knowledge')
        finally: probe.lock.release()

    def test_routes_authorization_read_key_and_payload(self):
        add_tool_routes(self.app, self.tasks, 'read-test', 'http://127.0.0.1:5173')
        self.assertEqual(self.client.get('/v1/workbench/tools/config').status_code, 401)
        headers = {**self.headers, 'Authorization': 'Bearer read-test', 'X-Knowledge-Intent': 'mcp-diagnose'}
        self.assertEqual(self.client.get('/v1/workbench/tools/config', headers=self.read_headers).status_code, 200)
        self.assertFalse(self.client.get('/v1/workbench/tools/clients', headers=self.read_headers).json()['clientVerified'])
        path = '/v1/workbench/tools/diagnose'
        for changes, status in [({'Authorization': 'Bearer write-test'}, 401), ({'Origin': 'https://evil.example'}, 403), ({'X-Knowledge-Library': '0'*64}, 409)]:
            self.assertEqual(self.client.post(path, json={'query': 'knowledge'}, headers={**headers, **changes}).status_code, status)
        for payload in [{'query': ''}, {'query':'a', 'command':'python'}, {'query':'a', 'taskId':str(uuid4())}, {'query':'\x00'}, {'query':'a','taskId':None,'revision':1}, {'query':'a','taskId':42,'revision':1}]:
            self.assertEqual(self.client.post(path,json=payload,headers=headers).status_code, 400)
        self.assertEqual(self.client.post(path,content='{"query":"a","query":"b"}',headers=headers).status_code,400)
        self.assertEqual(self.client.post(path,content='x'*4097,headers=headers).status_code,413)


if __name__ == '__main__': unittest.main()
