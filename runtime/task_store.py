"""D13 本机任务日志、稳定 Markdown 文件和独立的索引状态。"""
from __future__ import annotations

import json
import os
import sqlite3
import tempfile
from contextlib import closing
from pathlib import Path
from threading import Lock

from import_jobs import ImportJobs, job_id
from library_store import LibraryError

MAX_TASK_BYTES = 64 * 1024
STATES = ('todo', 'doing', 'done')


def payload(value):
    if not isinstance(value, dict) or set(value) != {'title', 'body', 'state'}:
        raise LibraryError('task_invalid', 400)
    title, body, state = value['title'], value['body'], value['state']
    if (not all(isinstance(v, str) for v in (title, body, state)) or state not in STATES
            or not title.strip() or len(title) > 160 or len(body) > 16000
            or any(ord(c) < 32 or ord(c) == 127 for c in title)
            or '\x00' in body or any(ord(c) < 32 and c not in '\n\r\t' for c in body)):
        raise LibraryError('task_invalid', 400)
    try:
        if len(json.dumps(value, ensure_ascii=False).encode()) > MAX_TASK_BYTES:
            raise LibraryError('task_too_large', 413)
    except UnicodeEncodeError:
        raise LibraryError('task_invalid', 400) from None
    return value


def markdown(identifier, value):
    # 原文放入动态围栏，防止用户正文改变任务元数据的结构。
    import re
    fence = '`' * max(3, 1 + max((len(m.group()) for m in re.finditer(r'`+', value['body'])), default=0))
    title = json.dumps(value['title'], ensure_ascii=False)
    return f'# Knowledge 任务\n\n任务 ID：{identifier}\n标题：{title}\n状态：{value["state"]}\n\n## 工作内容\n\n{fence}text\n{value["body"]}\n{fence}\n'.encode()


class TaskStore:
    def __init__(self, jobs: ImportJobs):
        self.jobs, self.store = jobs, jobs.store
        self.directory = jobs.directory / 'tasks'
        self.path = self.directory / 'tasks.sqlite3'
        self.lock = Lock()
        if self.enabled:
            self.check()
            self.directory.mkdir(exist_ok=True)
            with closing(self.connect(True)) as db, db:
                db.execute('''CREATE TABLE IF NOT EXISTS tasks (
                  id TEXT PRIMARY KEY, library_id TEXT NOT NULL, revision INTEGER NOT NULL,
                  payload TEXT NOT NULL, status TEXT NOT NULL, error TEXT, result TEXT,
                  created_at TEXT NOT NULL, updated_at TEXT NOT NULL)''')
                db.execute("UPDATE tasks SET status='unconfirmed',error='task_interrupted' WHERE status='pending'")

    @property
    def enabled(self):
        return self.jobs.importer is not None and self.jobs.writer is not None

    def check(self):
        self.jobs._check_paths()
        if self.directory.is_symlink() or self.path.is_symlink() or self.directory.resolve() != self.directory:
            raise LibraryError('task_storage_unavailable', 503)

    def connect(self, write=False):
        self.check()
        db = sqlite3.connect(self.path if write else self.path.as_uri() + '?mode=ro', uri=not write, timeout=2)
        db.row_factory = sqlite3.Row
        return db

    def project(self, row, detail=True):
        data = json.loads(row['payload'])
        result = json.loads(row['result']) if row['result'] else None
        item = dict(schemaVersion=1, id=row['id'], libraryId=row['library_id'], revision=row['revision'],
                    title=data['title'], state=data['state'], indexStatus=row['status'], error=row['error'],
                    document=result['document'] if result else None, createdAt=row['created_at'], updatedAt=row['updated_at'])
        if detail:
            item['body'] = data['body']
        return item

    def get(self, identifier):
        identifier = job_id(identifier)
        if not self.path.exists():
            raise LibraryError('task_not_found', 404)
        try:
            with closing(self.connect()) as db:
                row = db.execute('SELECT * FROM tasks WHERE id=? AND library_id=?', (identifier, self.store.library_id)).fetchone()
            if row is None:
                raise LibraryError('task_not_found', 404)
            return self.project(row)
        except sqlite3.Error:
            raise LibraryError('task_storage_unavailable', 503) from None

    def page(self, offset=0):
        self.check()
        if not self.path.exists():
            return dict(schemaVersion=1, libraryId=self.store.library_id, items=[], total=0, offset=offset)
        try:
            with closing(self.connect()) as db:
                db.execute('BEGIN')
                rows = db.execute('SELECT * FROM tasks WHERE library_id=? ORDER BY updated_at DESC,id LIMIT 20 OFFSET ?', (self.store.library_id, offset)).fetchall()
                total = db.execute('SELECT count(*) FROM tasks WHERE library_id=?', (self.store.library_id,)).fetchone()[0]
            return dict(schemaVersion=1, libraryId=self.store.library_id, items=[self.project(r, False) for r in rows], total=total, offset=offset)
        except sqlite3.Error:
            raise LibraryError('task_storage_unavailable', 503) from None

    def save(self, identifier, expected, value):
        identifier, value = job_id(identifier), payload(value)
        if not self.enabled:
            raise LibraryError('task_disabled', 403)
        if not self.lock.acquire(False):
            raise LibraryError('task_busy', 409)
        try:
            with closing(self.connect(True)) as db, db:
                row = db.execute('SELECT * FROM tasks WHERE id=?', (identifier,)).fetchone()
                encoded = json.dumps(value, ensure_ascii=False, sort_keys=True)
                if row is not None:
                    if row['library_id'] != self.store.library_id:
                        raise LibraryError('task_conflict', 409)
                    # 相同保存请求重放仅返回持久状态，不再次导入。
                    if row['revision'] == expected + 1 and row['payload'] == encoded:
                        return self.project(row)
                    if row['revision'] != expected:
                        raise LibraryError('task_conflict', 409)
                elif expected != 0:
                    raise LibraryError('task_conflict', 409)
                now = ImportJobs.now()
                db.execute('''INSERT INTO tasks VALUES (?,?,?,?,'pending',NULL,NULL,?,?)
                  ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,payload=excluded.payload,
                  status='pending',error=NULL,result=NULL,updated_at=excluded.updated_at''',
                           (identifier, self.store.library_id, expected + 1, encoded, now, now))
            return self._index(identifier, value)
        except sqlite3.Error:
            raise LibraryError('task_storage_unavailable', 503) from None
        finally:
            self.lock.release()

    def reindex(self, identifier, expected):
        if not self.enabled:
            raise LibraryError('task_disabled', 403)
        if not self.lock.acquire(False):
            raise LibraryError('task_busy', 409)
        try:
            item = self.get(identifier)
            if item['revision'] != expected:
                raise LibraryError('task_conflict', 409)
            if item['indexStatus'] == 'indexed':
                return item
            with closing(self.connect(True)) as db, db:
                db.execute("UPDATE tasks SET status='pending',error=NULL WHERE id=?", (identifier,))
            return self._index(identifier, {key: item[key] for key in ('title', 'body', 'state')})
        except sqlite3.Error:
            raise LibraryError('task_storage_unavailable', 503) from None
        finally:
            self.lock.release()

    def _file(self, identifier, content):
        self.check()
        target = self.directory / (identifier + '.md')
        if target.is_symlink():
            raise LibraryError('task_file_unavailable', 503)
        temporary = None
        try:
            with tempfile.NamedTemporaryFile(dir=self.directory, prefix='.task-', delete=False) as stream:
                temporary = Path(stream.name)
                stream.write(content); stream.flush(); os.fsync(stream.fileno())
            os.replace(temporary, target)
        finally:
            if temporary is not None:
                temporary.unlink(missing_ok=True)

    def _index(self, identifier, value):
        result, status, error = None, 'indexed', None
        content = markdown(identifier, value)
        try:
            self._file(identifier, content)
        except (OSError, LibraryError):
            status, error = 'failed', 'task_file_unavailable'
        if not error:
            try:
                result = self.jobs.importer.import_file('task-' + identifier + '.md', content)
            except LibraryError as exc:
                status, error = ('failed' if exc.code in {'import_busy', 'import_storage_unavailable'} else 'unconfirmed'), exc.code
            except Exception:
                status, error = 'unconfirmed', 'import_result_unconfirmed'
        with closing(self.connect(True)) as db, db:
            db.execute('UPDATE tasks SET status=?,error=?,result=? WHERE id=?',
                       (status, error, json.dumps(result, ensure_ascii=False) if result else None, identifier))
        return self.get(identifier)
