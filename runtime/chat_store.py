"""会话与模型配置复用已纳入备份的任务 SQLite，密钥只在 transport 内存／环境。"""
import copy
import hashlib
import json
import sqlite3
import time
from contextlib import closing
from threading import Lock
from chat_contract import bounded, branch, identifier, model_profile, new_session, now, text, uid, validate_session, MAX_MESSAGES
from chat_formats import import_chats
from chat_providers import ModelTransport, ProviderFailure, prompt_messages, route_models, validate_url
from library_store import LibraryError


class ChatStore:
    def __init__(self, tasks, transport=None):
        self.tasks, self.transport = tasks, transport or ModelTransport()
        self.lock = Lock()
        if self.enabled:
            with closing(tasks.connect(True)) as db, db:
                db.execute('CREATE TABLE IF NOT EXISTS chats (id TEXT PRIMARY KEY, library_id TEXT NOT NULL, revision INTEGER NOT NULL, payload TEXT NOT NULL)')
                db.execute('CREATE TABLE IF NOT EXISTS chat_settings (library_id TEXT PRIMARY KEY, payload TEXT NOT NULL)')
                for row in db.execute('SELECT * FROM chats').fetchall():
                    value = json.loads(row['payload']); changed = False
                    for request in value['requests']:
                        if request['status'] == 'pending':
                            request.update(status='interrupted', error='service_interrupted'); changed = True
                    if changed:
                        db.execute('UPDATE chats SET payload=?,revision=revision+1 WHERE id=?', (bounded(value), row['id']))

    @property
    def enabled(self):
        return self.tasks.enabled

    @property
    def library_id(self):
        self.tasks.store.check_identity()
        return self.tasks.store.library_id

    def exists(self):
        self.tasks.check()
        if not self.tasks.path.exists(): return False
        with closing(self.tasks.connect()) as db:
            return db.execute("SELECT 1 FROM sqlite_master WHERE name='chats'").fetchone() is not None

    def models(self):
        if not self.exists(): return []
        with closing(self.tasks.connect()) as db:
            row = db.execute('SELECT payload FROM chat_settings WHERE library_id=?', (self.library_id,)).fetchone()
        return json.loads(row[0]) if row else []

    def capability(self):
        return dict(schemaVersion=1, libraryId=self.library_id, enabled=self.enabled,
                    models=[dict(p, credentialsReady=self.transport.ready(p)) for p in self.models()])

    def configure(self, value):
        if not self.enabled: raise LibraryError('chat_disabled', 403)
        if not isinstance(value, dict) or set(value) != {'models', 'secrets'} or not isinstance(value['models'], list) or len(value['models']) > 20:
            raise LibraryError('chat_model_invalid', 400)
        profiles = [model_profile(p) for p in value['models']]
        ids = [p['id'] for p in profiles]
        if len(set(ids)) != len(ids): raise LibraryError('chat_model_duplicate', 400)
        for p in profiles: validate_url(p['baseUrl'])
        secrets = value['secrets']
        if not isinstance(secrets, dict) or set(secrets) - set(ids): raise LibraryError('chat_key_invalid', 400)
        for secret in secrets.values():
            if not isinstance(secret, str) or len(secret) > 4096 or any(ord(c) < 33 or ord(c) > 126 for c in secret):
                raise LibraryError('chat_key_invalid', 400)
        with closing(self.tasks.connect(True)) as db, db:
            db.execute('INSERT INTO chat_settings VALUES (?,?) ON CONFLICT(library_id) DO UPDATE SET payload=excluded.payload', (self.library_id, bounded(profiles)))
        for pid in list(self.transport.secrets):
            if pid not in ids: self.transport.secrets.pop(pid)
        for pid, key in secrets.items(): self.transport.set_secret(pid, key)
        return self.capability()

    def project(self, row):
        return dict(json.loads(row['payload']), revision=row['revision'], libraryId=row['library_id'])

    def get(self, sid):
        identifier(sid)
        if not self.exists(): raise LibraryError('chat_not_found', 404)
        with closing(self.tasks.connect()) as db:
            row = db.execute('SELECT * FROM chats WHERE id=? AND library_id=?', (sid, self.library_id)).fetchone()
        if row is None: raise LibraryError('chat_not_found', 404)
        return self.project(row)

    def page(self, offset=0):
        if type(offset) is not int or not 0 <= offset <= 100000: raise LibraryError('chat_query_invalid', 400)
        items, total = [], 0
        if self.exists():
            with closing(self.tasks.connect()) as db:
                db.execute('BEGIN')
                rows = db.execute('SELECT * FROM chats WHERE library_id=? ORDER BY rowid DESC LIMIT 20 OFFSET ?', (self.library_id, offset)).fetchall()
                total = db.execute('SELECT count(*) FROM chats WHERE library_id=?', (self.library_id,)).fetchone()[0]
            for row in rows:
                item = self.project(row)
                items.append({k: item[k] for k in ('id', 'title', 'revision', 'updatedAt', 'activeLeafId')})
        return dict(schemaVersion=1, libraryId=self.library_id, items=items, total=total, offset=offset)

    def persist(self, value, expected):
        if not self.enabled: raise LibraryError('chat_disabled', 403)
        # Binding and revision are server metadata, never part of portable payload.
        value = {k: v for k, v in value.items() if k not in ('revision', 'libraryId')}
        validate_session(value)
        value['updatedAt'] = now()
        with closing(self.tasks.connect(True)) as db, db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute('SELECT revision,library_id FROM chats WHERE id=?', (value['id'],)).fetchone()
            if row and (row['revision'] != expected or row['library_id'] != self.library_id) or not row and expected != 0:
                raise LibraryError('chat_conflict', 409)
            db.execute('INSERT INTO chats VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,payload=excluded.payload',
                       (value['id'], self.library_id, expected + 1, bounded(value)))
        return self.get(value['id'])

    def create(self, value):
        if not isinstance(value, dict) or set(value) != {'title'}: raise LibraryError('chat_invalid', 400)
        return self.persist(new_session(value['title']), 0)

    def select_branch(self, sid, value):
        if not isinstance(value, dict) or set(value) != {'revision', 'activeLeafId', 'title'}: raise LibraryError('chat_invalid', 400)
        if type(value['revision']) is not int or not 1 <= value['revision'] <= 1000000: raise LibraryError('chat_invalid', 400)
        session = self.get(sid)
        if any(r['status'] == 'pending' for r in session['requests']): raise LibraryError('chat_busy', 409)
        session.update(activeLeafId=value['activeLeafId'], title=value['title'])
        return self.persist(session, value['revision'])

    def import_archive(self, value):
        if not self.enabled: raise LibraryError('chat_disabled', 403)
        if not isinstance(value, dict) or set(value) != {'format', 'data'}: raise LibraryError('chat_import_invalid', 400)
        sessions = import_chats(value['data'], value['format'])
        ids = [s['id'] for s in sessions]
        if len(set(ids)) != len(ids): raise LibraryError('chat_import_duplicate', 400)
        # All conversions and collision checks occur before the single commit.
        with closing(self.tasks.connect(True)) as db, db:
            db.execute('BEGIN IMMEDIATE')
            for session in sessions:
                session = {k: v for k, v in session.items() if k not in ('revision', 'libraryId')}
                row = db.execute('SELECT * FROM chats WHERE id=?', (session['id'],)).fetchone()
                if row:
                    if row['library_id'] != self.library_id or json.loads(row['payload']) != session:
                        raise LibraryError('chat_import_conflict', 409)
                else:
                    db.execute('INSERT INTO chats VALUES (?,?,1,?)', (session['id'], self.library_id, bounded(session)))
        return dict(schemaVersion=1, importedIds=ids, libraryId=self.library_id)

    def send(self, sid, request):
        required = {'id', 'revision', 'parentId', 'text', 'mode', 'modelId', 'category', 'fallback', 'allowTextOnly'}
        if (not isinstance(request, dict) or set(request) != required or type(request['revision']) is not int or request['revision'] < 1
                or request['mode'] not in ('manual', 'auto') or request['category'] not in ('auto', 'general', 'code', 'reasoning', 'translation')
                or type(request['fallback']) is not bool or type(request['allowTextOnly']) is not bool
                or not isinstance(request['modelId'], str)):
            raise LibraryError('chat_request_invalid', 400)
        identifier(request['id']); text(request['text'], 16000)
        fingerprint = hashlib.sha256(bounded(request).encode('utf-8')).hexdigest()
        if not self.enabled: raise LibraryError('chat_disabled', 403)
        if not self.lock.acquire(False): raise LibraryError('chat_busy', 409)
        try:
            session = self.get(sid)
            previous = next((r for r in session['requests'] if r['id'] == request['id']), None)
            if previous:
                if previous.get('fingerprint') != fingerprint: raise LibraryError('chat_request_conflict', 409)
                return session  # A network request is never silently repeated, including after interruption.
            if session['revision'] != request['revision']: raise LibraryError('chat_conflict', 409)
            if any(r['status'] == 'pending' for r in session['requests']): raise LibraryError('chat_busy', 409)
            if request['parentId'] is not None: identifier(request['parentId'])
            messages = branch(session, request['parentId']) if request['parentId'] else []
            if request['text'].strip():
                if len(session['messages']) >= MAX_MESSAGES - 1: raise LibraryError('chat_too_many_messages', 413)
                user = dict(id=uid(), parentId=request['parentId'], role='user', content=request['text'],
                            blocks=[{'type': 'text', 'text': request['text']}], createdAt=now(), metadata={})
                messages.append(user)
            else:
                if not messages or messages[-1]['role'] != 'user': raise LibraryError('chat_retry_invalid', 400)
                user = messages[-1]
            prompt = prompt_messages(messages, request['allowTextOnly'])
            profiles, category, reason = route_models(self.models(), request, user['content'])
            record = dict(id=request['id'], fingerprint=fingerprint, status='pending', error=None,
                          mode=request['mode'], category=category, reason=reason, userMessageId=user['id'],
                          allowTextOnly=request['allowTextOnly'], attempts=[], createdAt=now())
            if request['text'].strip(): session['messages'].append(user)
            session['activeLeafId'] = user['id']; session['requests'].append(record)
            session = self.persist(session, request['revision'])
            record = session['requests'][-1]
            input_chars = sum(len(m['content']) for m in prompt)
            for profile in profiles:
                started = time.monotonic()
                attempt = dict(modelId=profile['id'], provider=profile['provider'], model=profile['model'],
                               status='failed', error=None, durationMs=0, inputChars=input_chars)
                try:
                    if input_chars > profile['maxInputChars']: raise ProviderFailure('context_budget_exceeded', True)
                    result = self.transport.call(profile, prompt)
                    assistant = dict(id=uid(), parentId=user['id'], role='assistant', content=result['content'],
                                     blocks=[{'type': 'text', 'text': result['content']}], createdAt=now(),
                                     metadata=dict(modelId=profile['id'], provider=profile['provider'], model=profile['model'],
                                                   usage=result['usage'], finishReason=result['finishReason'], requestId=request['id']))
                    # Budget and validation must pass before marking a generation completed.
                    candidate = copy.deepcopy(session); candidate['messages'].append(assistant)
                    candidate['activeLeafId'] = assistant['id']; bounded(candidate)
                    session['messages'].append(assistant); session['activeLeafId'] = assistant['id']
                    attempt.update(status='completed', usage=result['usage'], finishReason=result['finishReason'])
                    record.update(status='completed', error=None)
                except ProviderFailure as exc:
                    attempt['error'] = exc.code
                    record['error'] = exc.code
                    if not exc.retryable:
                        attempt['stopFallback'] = True
                except LibraryError:
                    attempt['error'] = 'session_budget_exceeded'; record['error'] = attempt['error']; attempt['stopFallback'] = True
                except Exception:
                    # Provider exceptions must not disclose request headers, URL keys or response bodies.
                    attempt['error'] = 'provider_internal_error'; record['error'] = attempt['error']; attempt['stopFallback'] = True
                attempt['durationMs'] = int((time.monotonic() - started) * 1000)
                record['attempts'].append(attempt)
                # Persist every completed attempt so crashes never erase a fallback decision.
                if record['status'] != 'completed' and (attempt.get('stopFallback') or profile == profiles[-1]): record['status'] = 'failed'
                session = self.persist(session, session['revision']); record = session['requests'][-1]
                if record['status'] in ('completed', 'failed'): break
            return session
        except sqlite3.Error:
            raise LibraryError('chat_storage_unavailable', 503) from None
        finally:
            self.lock.release()
