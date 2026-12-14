"""D13 使用真实隔离 SQLite 验证持久任务、独立会话检索和失败边界。"""
import hashlib
import threading
import unittest
from contextlib import closing
from unittest.mock import patch
from uuid import uuid4, UUID
from fastapi import FastAPI
from fastapi.testclient import TestClient
from knowledge.application import KnowledgeLibrary
from knowledge.storage import create_session_factory
import test_import
from import_jobs import ImportJobs
from task_store import TaskStore
from task_routes import add_task_routes
from library_store import LibraryError


class TaskTests(unittest.TestCase):
    def setUp(self):
        test_import.ImportTests.setUp(self)
        self.jobs = ImportJobs(self.store, self.service)
        self.tasks = TaskStore(self.jobs)
        add_task_routes(self.app, self.tasks, 'read-test', 'write-test', 'http://127.0.0.1:5173')
        self.identifier = str(uuid4())
        self.value = {'title': 'Knowledge D13 任务 中文', 'state': 'doing', 'body': 'knowledge taskcrosssession\n\n正文 `围栏` 😀'}
        self.headers = {**self.headers, 'Content-Type': 'application/json', 'X-Knowledge-Intent': 'task-save'}
        self.read_headers = {'Authorization': 'Bearer read-test'}

    def tearDown(self):
        self.jobs.close()
        test_import.ImportTests.tearDown(self)

    def post(self, revision=0, value=None, headers=None):
        return self.client.post(f'/v1/workbench/tasks/{self.identifier}?revision={revision}', json=value or self.value, headers=headers or self.headers)

    def test_restart_file_and_independent_knowledge_session_search(self):
        first = self.post().json()
        self.assertEqual(first['indexStatus'], 'indexed')
        self.assertEqual(first['body'], self.value['body'])
        file = self.tasks.directory / (self.identifier + '.md')
        self.assertIn('正文 `围栏` 😀', file.read_text(encoding='utf-8'))
        self.jobs.close(); self.jobs = ImportJobs(self.store, self.service); resumed = TaskStore(self.jobs)
        self.assertEqual(resumed.get(self.identifier), first)
        other = KnowledgeLibrary(create_session_factory(self.engine))
        found = other.search('taskcrosssession', source_id=UUID(first['document']['sourceId']))
        self.assertTrue(found.hits)
        self.assertEqual(resumed.page()['total'], 1)

    def test_version_conflict_and_duplicate_save_do_not_import_twice(self):
        with patch.object(self.service, 'import_file', wraps=self.service.import_file) as importer:
            first = self.post().json(); repeat = self.post(value=dict(reversed(list(self.value.items())))).json()
            self.assertEqual(first, repeat); self.assertEqual(importer.call_count, 1)
            changed = {**self.value, 'body': 'knowledge tasknextversion', 'state': 'done'}
            second = self.post(1, changed).json()
            self.assertEqual(second['revision'], 2)
            self.assertEqual(second['document']['sourceId'], first['document']['sourceId'])
            self.assertNotEqual(second['document']['id'], first['document']['id'])
            self.assertEqual(self.post(1).status_code, 409)
            self.assertEqual(self.post(0).status_code, 409)
        self.assertEqual(self.tasks.get(self.identifier)['state'], 'done')

    def test_file_failure_keeps_record_and_explicit_reindex(self):
        with patch.object(self.tasks, '_file', side_effect=OSError('disk')):
            item = self.post().json()
        self.assertEqual(item['indexStatus'], 'failed')
        self.assertEqual(item['error'], 'task_file_unavailable')
        self.assertEqual(self.tasks.get(self.identifier)['body'], self.value['body'])
        self.assertEqual(self.store.page('documents', 20, 0)['total'], 0)
        self.assertEqual(self.post().json(), item)
        indexed = self.tasks.reindex(self.identifier, 1)
        self.assertEqual(indexed['indexStatus'], 'indexed'); self.assertEqual(indexed['revision'], 1)
        self.assertEqual(self.tasks.reindex(self.identifier, 1), indexed)

    def test_import_busy_keeps_file_and_uncertain_postwrite_result_not_success(self):
        self.service.lock.acquire()
        try: item = self.post().json()
        finally: self.service.lock.release()
        self.assertEqual(item['indexStatus'], 'failed'); self.assertEqual(item['error'], 'import_busy')
        self.assertTrue((self.tasks.directory / (self.identifier + '.md')).exists())
        original = self.service.import_file
        def ambiguous(*args):
            original(*args); raise LibraryError('import_result_unconfirmed')
        with patch.object(self.service, 'import_file', side_effect=ambiguous):
            result = self.tasks.reindex(self.identifier, 1)
        self.assertEqual(result['indexStatus'], 'unconfirmed'); self.assertIsNone(result['document'])
        self.assertEqual(self.tasks.reindex(self.identifier, 1)['indexStatus'], 'indexed')
        self.assertEqual(self.store.page('documents', 20, 0)['total'], 1)

    def test_readonly_history_and_interrupted_recovery(self):
        first = self.post().json()
        with closing(self.tasks.connect(True)) as db, db:
            db.execute("UPDATE tasks SET status='pending',result=NULL")
        self.jobs.close(); self.jobs = ImportJobs(self.store, self.service); tasks = TaskStore(self.jobs)
        self.assertEqual(tasks.get(self.identifier)['indexStatus'], 'unconfirmed')
        self.jobs.close(); readonly = TaskStore(ImportJobs(self.store, None))
        before = hashlib.sha256(readonly.path.read_bytes()).hexdigest()
        self.assertEqual(readonly.get(self.identifier)['body'], first['body'])
        self.assertEqual(readonly.page()['total'], 1)
        with self.assertRaises(LibraryError): readonly.save(str(uuid4()), 0, self.value)
        app = FastAPI(); add_task_routes(app, readonly, 'read-test', 'write-test', 'http://127.0.0.1:5173')
        with TestClient(app) as client:
            self.assertFalse(client.get('/v1/workbench/tasks/capabilities', headers=self.read_headers).json()['enabled'])
            self.assertEqual(client.post(f'/v1/workbench/tasks/{self.identifier}?revision=1', headers=self.headers, json=self.value).status_code, 403)
        self.assertEqual(before, hashlib.sha256(readonly.path.read_bytes()).hexdigest())

    def test_auth_origin_library_payload_and_path_boundaries(self):
        self.assertEqual(self.client.get('/v1/workbench/tasks').status_code, 401)
        for changes, status in [({'Authorization': 'Bearer read-test'}, 401), ({'Origin': 'https://evil.example'}, 403), ({'X-Knowledge-Intent': 'single-file-import'}, 403), ({'X-Knowledge-Library': '0'*64}, 409)]:
            self.assertEqual(self.post(headers={**self.headers, **changes}).status_code, status)
        for value in [{**self.value, 'title': ''}, {**self.value, 'state': 'delete'}, {**self.value, 'path': '/other'}, {**self.value, 'body': '\x00'}, {**self.value, 'body': 'a'*16001}]:
            self.assertEqual(self.post(value=value).status_code, 400)
        path = f'/v1/workbench/tasks/{self.identifier}'
        self.assertEqual(self.client.post(path+'?revision=0&database=x', json=self.value, headers=self.headers).status_code, 400)
        self.assertEqual(self.client.post(path+'?revision=0&revision=0', json=self.value, headers=self.headers).status_code, 400)
        self.assertEqual(self.client.post(path+'?revision=0', content='{"title":"a","title":"b","body":"","state":"todo"}', headers=self.headers).status_code, 400)
        self.assertEqual(self.client.post(path+'?revision=0', content=b'x'*65537, headers=self.headers).status_code, 413)
        self.assertEqual(self.client.get('/v1/workbench/tasks?offset=-1', headers=self.read_headers).status_code, 400)
        self.assertEqual(self.tasks.page()['total'], 0)

    def test_concurrent_save_is_observable_and_busy(self):
        started, finish = threading.Event(), threading.Event()
        original = self.service.import_file
        def slow(*args): started.set(); finish.wait(5); return original(*args)
        with patch.object(self.service, 'import_file', side_effect=slow):
            outcome = []; thread = threading.Thread(target=lambda: outcome.append(self.post().json())); thread.start()
            try:
                self.assertTrue(started.wait(5)); self.assertEqual(self.tasks.get(self.identifier)['indexStatus'], 'pending')
                self.assertEqual(self.post().status_code, 409)
            finally: finish.set(); thread.join(10)
        self.assertEqual(outcome[0]['indexStatus'], 'indexed')

    def test_symlink_and_database_replacement_rejected(self):
        file = self.tasks.directory / (self.identifier + '.md'); external = self.tasks.directory / 'external.txt'; external.write_text('unchanged'); file.symlink_to(external)
        item = self.post().json(); self.assertEqual(item['error'], 'task_file_unavailable'); self.assertEqual(external.read_text(), 'unchanged')
        self.engine.dispose()  # Windows requires closing pooled SQLite handles before replacing the fixture.
        old = self.database.with_suffix('.old'); self.database.rename(old); self.database.write_bytes(old.read_bytes())
        with self.assertRaises(LibraryError): self.tasks.page()


if __name__ == '__main__': unittest.main()
