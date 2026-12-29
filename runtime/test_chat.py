"""真实 SQLite／HTTP 验证统一会话、三种适配、幂等与回退；不使用付费凭据。"""
import copy
import json
import os
import tempfile
import threading
import unittest
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch
from chat_contract import branch, new_session, uid, validate_session
from chat_formats import import_chats
from chat_providers import ModelTransport, ProviderFailure, validate_url
from chat_routes import add_chat_routes
from chat_store import ChatStore
from import_jobs import ImportJobs
from task_store import TaskStore
from library_store import LibraryError, LibraryStore
import test_import
import backup_store


def profile(pid='first', provider='openai', categories=None, base='http://127.0.0.1:12345/v1'):
    return dict(id=pid, label=pid, provider=provider, baseUrl=base, model='test-model', keyEnv='',
                categories=categories or ['general'], maxInputChars=32000, maxOutputTokens=100, enabled=True)


class FakeTransport(ModelTransport):
    def __init__(self):
        super().__init__(); self.calls = []; self.failures = {}

    def call(self, model, messages):
        self.calls.append((model['id'], copy.deepcopy(messages)))
        if model['id'] in self.failures: raise self.failures[model['id']]
        return dict(content='回复：' + model['id'], usage={'prompt_tokens': 10, 'completion_tokens': 5}, finishReason='stop')


class ChatTests(unittest.TestCase):
    def setUp(self):
        test_import.ImportTests.setUp(self)
        self.jobs = ImportJobs(self.store, self.service); self.tasks = TaskStore(self.jobs)
        self.transport = FakeTransport(); self.chats = ChatStore(self.tasks, self.transport)
        add_chat_routes(self.app, self.chats, 'read-test', 'write-test', 'http://127.0.0.1:5173')
        self.headers.update({'Content-Type': 'application/json', 'X-Knowledge-Intent': 'chat-write'})
        self.read = {'Authorization': 'Bearer read-test'}
        self.chats.configure({'models': [profile(), profile('second', 'anthropic', ['code', 'reasoning'])], 'secrets': {}})
        self.session = self.chats.create({'title': '中文 🧪 会话'})

    def tearDown(self):
        self.jobs.close(); test_import.ImportTests.tearDown(self)

    def request(self, session=None, **kwargs):
        s = session or self.session
        return dict(id=uid(), revision=s['revision'], parentId=s['activeLeafId'], text='你好', mode='manual', modelId='first', category='auto', fallback=False, allowTextOnly=False, **kwargs)

    def send(self, session=None, **kwargs):
        r = self.request(session); r.update(kwargs)
        return self.chats.send((session or self.session)['id'], r)

    def test_manual_switch_keeps_all_context_and_sources(self):
        first = self.send(); second = self.send(first, modelId='second', text='继续编程')
        self.assertEqual(len(second['messages']), 4)
        self.assertEqual([m['metadata']['modelId'] for m in second['messages'] if m['role'] == 'assistant'], ['first', 'second'])
        self.assertEqual(len(self.transport.calls[1][1]), 3)
        self.assertEqual(self.transport.calls[1][1][1]['content'], '回复：first')
        restarted = ChatStore(self.tasks)
        self.assertEqual(restarted.get(second['id']), second)

    def test_auto_category_and_configuration_priority(self):
        result = self.send(mode='auto', text='用 Python 编写函数')
        self.assertEqual(result['requests'][-1]['category'], 'code')
        self.assertEqual(self.transport.calls[0][0], 'second')
        self.assertEqual(result['requests'][-1]['attempts'][0]['usage']['prompt_tokens'], 10)

    def test_fallback_records_failure_and_success(self):
        self.transport.failures['first'] = ProviderFailure('http_429', True)
        result = self.send(fallback=True)
        record = result['requests'][-1]
        self.assertEqual(record['status'], 'completed'); self.assertIsNone(record['error'])
        self.assertEqual([(a['modelId'], a['status']) for a in record['attempts']], [('first', 'failed'), ('second', 'completed')])
        self.assertEqual(len(result['messages']), 2)

    def test_fallback_disabled_and_nonretryable_stop(self):
        self.transport.failures['first'] = ProviderFailure('http_429', True)
        result = self.send(); self.assertEqual(len(self.transport.calls), 1)
        self.assertEqual(result['requests'][-1]['status'], 'failed'); self.assertEqual(len(result['messages']), 1)
        self.transport.calls.clear(); self.transport.failures['first'] = ProviderFailure('http_400', False)
        result = self.send(result, text='', fallback=True)
        self.assertEqual(len(self.transport.calls), 1); self.assertEqual(result['requests'][-1]['status'], 'failed')
        self.assertEqual(len(result['messages']), 1)

    def test_request_replay_never_calls_model_twice(self):
        request = self.request(); first = self.chats.send(self.session['id'], request)
        self.assertEqual(self.chats.send(self.session['id'], request), first)
        self.assertEqual(len(self.transport.calls), 1)
        request['text'] = '不同正文'
        with self.assertRaises(LibraryError) as error: self.chats.send(self.session['id'], request)
        self.assertEqual(error.exception.code, 'chat_request_conflict')

    def test_revision_conflict_and_busy_do_not_call_model(self):
        self.send()
        with self.assertRaises(LibraryError): self.send()
        self.chats.lock.acquire()
        try:
            with self.assertRaises(LibraryError) as error: self.send()
            self.assertEqual(error.exception.code, 'chat_busy')
        finally: self.chats.lock.release()
        self.assertEqual(len(self.transport.calls), 1)

    def test_interrupted_pending_is_not_resubmitted(self):
        value = copy.deepcopy(self.session)
        r = dict(id=uid(), status='pending', attempts=[], fingerprint='test', reason='测试中断', category='general', mode='manual')
        value['requests'].append(r); value = self.chats.persist(value, 1)
        restarted = ChatStore(self.tasks, self.transport)
        recovered = restarted.get(value['id'])
        self.assertEqual(recovered['requests'][0]['status'], 'interrupted')
        self.assertEqual(recovered['revision'], value['revision'] + 1)
        self.assertEqual(self.transport.calls, [])

    def test_branch_switch_preserves_sibling_history(self):
        first = self.send()
        self.chats.select_branch(first['id'], dict(revision=first['revision'], title=first['title'], activeLeafId=first['messages'][0]['id']))
        selected = self.chats.get(first['id'])
        branched = self.send(selected, text='', modelId='second')
        self.assertEqual(len(branched['messages']), 3)
        self.assertEqual([m['content'] for m in branch(branched)], ['你好', '回复：second'])
        self.assertEqual(branched['messages'][1]['parentId'], branched['messages'][2]['parentId'])

    def test_context_budget_no_silent_truncation(self):
        models = [profile(), profile('second')]; models[0]['maxInputChars'] = 1000
        self.chats.configure({'models': models, 'secrets': {}})
        result = self.send(text='中文' * 1000, fallback=True)
        self.assertEqual(result['requests'][0]['attempts'][0]['error'], 'context_budget_exceeded')
        self.assertEqual(self.transport.calls[0][0], 'second'); self.assertEqual(len(self.transport.calls[0][1][0]['content']), 2000)

    def test_raw_attachments_require_explicit_text_only(self):
        imported = import_chats({'messages': [{'role': 'user', 'content': [{'type': 'text', 'text': '图片的说明'}, {'type': 'image_url', 'image_url': {'url': 'https://example.invalid/a.png'}}]}]}, 'openai')[0]
        session = self.chats.persist(imported, 0)
        with self.assertRaises(LibraryError) as error: self.send(session, text='')
        self.assertEqual(error.exception.code, 'chat_text_only_confirmation_required')
        result = self.send(session, text='', allowTextOnly=True)
        self.assertEqual(result['messages'][0]['blocks'][1]['type'], 'image_url')

    def test_keys_not_in_database_exports_or_capability(self):
        key = 'fake-secret-only-for-test'
        self.chats.configure({'models': [profile()], 'secrets': {'first': key}})
        self.assertTrue(self.chats.capability()['models'][0]['credentialsReady'])
        self.assertNotIn(key, json.dumps(self.chats.capability()))
        self.assertNotIn(key.encode(), self.tasks.path.read_bytes())
        self.assertEqual(ChatStore(self.tasks).transport.secrets, {})

    def test_http_auth_origin_binding_and_bounded_invalid_json(self):
        path = '/v1/workbench/chat/sessions'
        self.assertEqual(self.client.post(path, json={'title': 'test'}, headers=self.read).status_code, 401)
        for field, replacement, status in [('Origin', 'https://evil.invalid', 403), ('X-Knowledge-Library', 'b' * 64, 409), ('X-Knowledge-Intent', 'task-save', 403), ('Content-Type', 'text/plain', 415)]:
            with self.subTest(field=field):
                headers = {**self.headers, field: replacement}
                self.assertEqual(self.client.post(path, json={'title': 'test'}, headers=headers).status_code, status)
        self.assertEqual(self.client.post(path, content=b'{"title":"a","title":"b"}', headers=self.headers).status_code, 400)
        self.assertEqual(self.client.post(path, content=b'{"title":NaN}', headers=self.headers).status_code, 400)
        self.assertEqual(self.client.get(path + '?offset=01', headers=self.read).status_code, 400)
        self.assertEqual(self.client.get(path, headers=self.read).status_code, 200)

    def test_http_send_and_export_share_persisted_session(self):
        request = self.request()
        response = self.client.post(f'/v1/workbench/chat/sessions/{self.session["id"]}/send', json=request, headers=self.headers)
        self.assertEqual(response.status_code, 200, response.text)
        exported = self.client.get(f'/v1/workbench/chat/sessions/{self.session["id"]}/export', headers=self.read)
        self.assertEqual(exported.json()['session'], response.json())
        self.assertIn('回复：first', exported.json()['markdown'])
        self.assertEqual(exported.headers['cache-control'], 'no-store')

    def test_import_all_or_nothing_conflict_and_roundtrip(self):
        original = self.send()
        self.chats.import_archive({'format': 'workbench', 'data': original})
        another = new_session('另一个会话'); conflict = copy.deepcopy(original); conflict['title'] = 'changed'
        with self.assertRaises(LibraryError): self.chats.import_archive({'format': 'workbench', 'data': {'format': 'knowledge-chat-archive', 'sessions': [another, conflict]}})
        self.assertEqual(self.chats.page()['total'], 1)
        self.assertEqual(self.chats.get(original['id']), original)

    def test_readonly_service_and_storage_identity(self):
        self.jobs.close(); self.jobs = ImportJobs(self.store, None)
        readonly = ChatStore(TaskStore(self.jobs))
        self.assertEqual(readonly.page()['total'], 1); self.assertFalse(readonly.capability()['enabled'])
        with self.assertRaises(LibraryError): readonly.create({'title': 'blocked'})

    def test_backup_cross_install_rebind_includes_chat_and_profiles(self):
        original = self.send()
        with tempfile.TemporaryDirectory() as output, tempfile.TemporaryDirectory() as target:
            archive = Path(output) / 'chat.knwb'
            self.jobs.close()
            backup_store.snapshot(self.database, archive, self.jobs.directory)
            self.assertEqual(backup_store.inspect(archive)['counts']['chats'], 1)
            destination = Path(target).resolve() / 'new.db'
            backup_store.sqlite_copy(self.database, destination)
            directory = destination.parent / (destination.name + '.workbench-imports'); directory.mkdir()
            backup_store.apply_snapshot(archive, destination, directory)
            new_library = LibraryStore(destination)
            with closing(__import__('sqlite3').connect(directory / 'tasks/tasks.sqlite3')) as db:
                library_id, payload = db.execute('SELECT library_id,payload FROM chats').fetchone()
                self.assertEqual(library_id, new_library.library_id)
                self.assertEqual(json.loads(payload)['messages'], original['messages'])
                self.assertEqual(db.execute('SELECT library_id FROM chat_settings').fetchone()[0], new_library.library_id)


class ChatFormatTests(unittest.TestCase):
    def test_chatgpt_tree_and_raw_fields_roundtrip(self):
        raw = {'title': '树', 'current_node': 'b', 'mapping': {
            'root': {'parent': None, 'message': None},
            'u': {'parent': 'root', 'message': {'author': {'role': 'user'}, 'content': {'parts': ['hello']}}},
            'a': {'parent': 'u', 'message': {'author': {'role': 'assistant'}, 'content': {'parts': ['first']}}},
            'b': {'parent': 'u', 'message': {'author': {'role': 'assistant'}, 'content': {'parts': ['second']}, 'custom': {'retain': True}}}}}
        session = import_chats(raw, 'chatgpt')[0]
        self.assertEqual(len(session['messages']), 3)
        self.assertEqual([m['content'] for m in branch(session)], ['hello', 'second'])
        self.assertEqual(import_chats(session, 'workbench')[0], session)
        self.assertEqual(session['source']['raw'], raw)

    def test_claude_text_attachments_and_tool_json_are_archived(self):
        raw = {'name': 'Claude', 'chat_messages': [{'sender': 'human', 'text': 'hello', 'attachments': [{'id': 'file1'}]}, {'sender': 'assistant', 'content': [{'type': 'text', 'text': 'reply'}, {'type': 'tool_use', 'name': 'search', 'input': {}}]}]}
        s = import_chats(raw, 'claude')[0]
        self.assertEqual([m['role'] for m in s['messages']], ['user', 'assistant'])
        self.assertEqual(s['source']['raw'], raw)

    def test_invalid_tree_cycles_duplicates_and_unknown_formats(self):
        s = new_session(); mid = uid()
        s['messages'] = [{'id': mid, 'parentId': mid, 'role': 'user', 'content': 'x', 'blocks': []}]
        for operation in [lambda: validate_session(s), lambda: import_chats({}, 'unknown'), lambda: import_chats({'mapping': {}}, 'chatgpt') if False else import_chats({'messages': [{'role': 'invalid', 'content': 'x'}]}, 'openai')]:
            with self.assertRaises(LibraryError): operation()


class ProviderHTTPTests(unittest.TestCase):
    def setUp(self):
        self.requests = []; self.reply = {}; self.status = 200
        owner = self
        class Handler(BaseHTTPRequestHandler):
            def do_POST(self):
                owner.requests.append((self.path, dict(self.headers), json.loads(self.rfile.read(int(self.headers['Content-Length'])))))
                self.send_response(owner.status); self.send_header('Content-Type', 'application/json'); self.end_headers(); self.wfile.write(json.dumps(owner.reply).encode())
            def log_message(self, *_): pass
        self.server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True); self.thread.start()
        self.transport = ModelTransport(); self.base = f'http://127.0.0.1:{self.server.server_port}'
        self.messages = [{'role': 'system', 'content': 'instructions'}, {'role': 'user', 'content': '中文'}]

    def tearDown(self):
        self.server.shutdown(); self.server.server_close(); self.thread.join()

    def test_openai_anthropic_gemini_http_contracts(self):
        fixtures = [('openai', '/v1', {'choices': [{'message': {'content': 'OpenAI'}, 'finish_reason': 'stop'}], 'usage': {'prompt_tokens': 2}}),
                    ('anthropic', '/v1', {'content': [{'type': 'text', 'text': 'Claude'}], 'stop_reason': 'end_turn', 'usage': {'input_tokens': 2}}),
                    ('gemini', '/v1beta', {'candidates': [{'content': {'parts': [{'text': 'Gemini'}]}, 'finishReason': 'STOP'}], 'usageMetadata': {'promptTokenCount': 2}})]
        for provider, suffix, reply in fixtures:
            with self.subTest(provider=provider):
                self.reply = reply; p = profile(provider=provider, base=self.base + suffix)
                self.transport.set_secret('first', 'fake-test-key')
                result = self.transport.call(p, self.messages)
                self.assertTrue(result['content']); path, headers, payload = self.requests[-1]
                self.assertNotIn('fake-test-key', path); self.assertEqual(payload.get('max_tokens', payload.get('generationConfig', {}).get('maxOutputTokens')), 100)
                if provider == 'openai': self.assertEqual(headers['Authorization'], 'Bearer fake-test-key'); self.assertEqual(path, '/v1/chat/completions')
                if provider == 'anthropic': self.assertEqual(payload['system'], 'instructions'); self.assertEqual(path, '/v1/messages')
                if provider == 'gemini': self.assertEqual(payload['systemInstruction']['parts'][0]['text'], 'instructions'); self.assertEqual(path, '/v1beta/models/test-model:generateContent')

    def test_status_classification_no_body_or_secret_leak(self):
        for status, retryable in [(400, False), (401, True), (429, True), (503, True), (302, False)]:
            self.status = status; self.reply = {'error': 'fake-secret-test'}
            with self.assertRaises(ProviderFailure) as error: self.transport.call(profile(base=self.base + '/v1'), self.messages)
            self.assertEqual(error.exception.retryable, retryable); self.assertEqual(str(error.exception), 'http_' + str(status))

    def test_invalid_empty_and_credential_reflection_rejected(self):
        self.reply = {'choices': [{'message': {'content': 'fake-test-key'}}]}
        self.transport.set_secret('first', 'fake-test-key')
        with self.assertRaises(ProviderFailure) as error: self.transport.call(profile(base=self.base + '/v1'), self.messages)
        self.assertEqual(error.exception.code, 'credential_reflection')
        self.reply = {'choices': []}
        with self.assertRaises(ProviderFailure): self.transport.call(profile(base=self.base + '/v1'), self.messages)

    def test_url_credentials_redirect_targets_and_remote_http_rejected(self):
        for url in ['http://example.com/v1', 'https://user:pass@example.com/v1', 'https://example.com/v1?key=secret', 'https://example.com/#fragment', 'file:///tmp/a', 'http://127.0.0.1:99999/v1']:
            with self.subTest(url=url), self.assertRaises(LibraryError): validate_url(url)
        self.assertEqual(validate_url('http://127.0.0.1:11434/v1'), 'http://127.0.0.1:11434/v1')


if __name__ == '__main__': unittest.main()
