"""真实 SQLite、任务证据、WAL 与恢复中断验证；全部在临时目录。"""
import json
from contextlib import closing
import sqlite3
import tempfile
import unittest
import zipfile
from pathlib import Path
from uuid import uuid4
from unittest.mock import patch
from sqlalchemy.engine import URL
from knowledge.storage import create_sqlite_engine, create_schema
from import_jobs import ImportJobs
from import_service import ImportService
from library_store import LibraryStore
from task_store import TaskStore
import backup_store as bs


class BackupTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.root = Path(self.tmp.name).resolve()
        self.database = self.root / 'data/libraries/workbench.db'; self.database.parent.mkdir(parents=True)
        self.engine = create_sqlite_engine(URL.create('sqlite+pysqlite', database=str(self.database)).render_as_string(hide_password=False)); create_schema(self.engine)
        self.store = LibraryStore(self.database); self.service = ImportService(self.store, self.engine)
        self.jobs = ImportJobs(self.store, self.service); self.tasks = TaskStore(self.jobs)
        self.job = self.jobs.create(str(uuid4()), '中文 空格.md', 'version', b'# Knowledge\n\nknowledge snapshot evidence\n')
        self.task = self.tasks.save(str(uuid4()), 0, {'title': '中文任务', 'state': 'doing', 'body': 'knowledge task evidence'})
        self.archive = self.root / 'export.knwb'
        self.jobs.close(); self.engine.dispose()

    def tearDown(self):
        self.jobs.close(); self.engine.dispose(); self.tmp.cleanup()

    def open_tasks(self, database=None):
        store = LibraryStore(database or self.database)
        return TaskStore(ImportJobs(store, None))

    def test_roundtrip_preserves_identity_tasks_evidence_and_managed_files(self):
        identity = self.store.library_id; report = bs.backup(self.database, self.archive)
        self.assertEqual(report['counts']['tasks'], 1); self.assertEqual(report['counts']['jobs'], 1)
        with closing(sqlite3.connect(self.tasks.path)) as db, db: db.execute("UPDATE tasks SET payload=?", (json.dumps({'title': 'changed', 'state': 'done', 'body': ''}),))
        bs.restore(self.database, self.archive)
        self.assertEqual(LibraryStore(self.database).library_id, identity)
        self.assertEqual(self.open_tasks().get(self.task['id']), self.task)
        self.assertIn('中文任务', (self.tasks.directory / (self.task['id'] + '.md')).read_text(encoding='utf-8'))
        self.assertFalse(bs.journal_paths(self.database)[0].exists())

    def test_member_limit_counts_databases_and_manifest_before_publishing(self):
        bs.backup(self.database, self.archive)
        with zipfile.ZipFile(self.archive) as archive: members = len(archive.infolist())
        with patch.object(bs, 'MAX_MEMBERS', members):
            bs.backup(self.database, self.archive)
            bs.inspect(self.archive)
            bs.restore(self.database, self.archive)
        before = bs.digest(self.archive)
        with patch.object(bs, 'MAX_MEMBERS', members - 1):
            with self.assertRaisesRegex(bs.BackupError, 'backup_too_large'): bs.backup(self.database, self.archive)
        self.assertEqual(bs.digest(self.archive), before)

    def test_long_names_cannot_publish_an_oversized_manifest(self):
        bs.backup(self.database, self.archive)
        before = bs.digest(self.archive)
        with zipfile.ZipFile(self.archive) as archive: limit = archive.getinfo('manifest.json').file_size + 100
        (self.tasks.directory / ('长' * 70 + '.md')).write_text('managed snapshot', encoding='utf-8')
        with patch.object(bs, 'MAX_MANIFEST', limit):
            with self.assertRaisesRegex(bs.BackupError, 'backup_too_large'): bs.backup(self.database, self.archive)
        self.assertEqual(bs.digest(self.archive), before)
        bs.backup(self.database, self.archive); bs.inspect(self.archive); bs.restore(self.database, self.archive)

    def test_total_limit_includes_serialized_manifest(self):
        bs.backup(self.database, self.archive)
        with zipfile.ZipFile(self.archive) as archive: size = sum(info.file_size for info in archive.infolist())
        before = bs.digest(self.archive)
        with patch.object(bs, 'MAX_TOTAL', size - 128):
            with self.assertRaisesRegex(bs.BackupError, 'backup_too_large'): bs.backup(self.database, self.archive)
        self.assertEqual(bs.digest(self.archive), before)

    def test_cross_install_rebinds_ids_and_locators_without_changing_checksum(self):
        bs.backup(self.database, self.archive)
        other = self.root / 'other/libraries/workbench.db'; other.parent.mkdir(parents=True)
        engine = create_sqlite_engine(URL.create('sqlite+pysqlite', database=str(other)).render_as_string(hide_password=False)); create_schema(engine); engine.dispose()
        bs.restore(other, self.archive)
        task = self.open_tasks(other).get(self.task['id'])
        self.assertEqual(task['document'], self.task['document']); self.assertNotEqual(task['libraryId'], self.task['libraryId'])
        with closing(sqlite3.connect(other)) as db, db:
            rows = db.execute('SELECT locator FROM documents').fetchall()
        self.assertTrue(all(str(other.parent) in r[0] for r in rows))

    def test_writer_lock_refuses_running_write_host(self):
        self.jobs = ImportJobs(self.store, self.service)
        with self.assertRaisesRegex(bs.BackupError, 'backup_writer_busy'): bs.backup(self.database, self.archive)

    def test_bad_backup_does_not_touch_live_database(self):
        bs.backup(self.database, self.archive); before = bs.digest(self.database)
        with zipfile.ZipFile(self.archive, 'a') as archive: archive.writestr('../escape', b'bad')
        with self.assertRaises(bs.BackupError): bs.restore(self.database, self.archive)
        self.assertEqual(bs.digest(self.database), before)

    def test_checksum_and_evidence_corruption_refused(self):
        bs.backup(self.database, self.archive)
        broken = self.root / 'broken.knwb'
        with zipfile.ZipFile(self.archive) as src, zipfile.ZipFile(broken, 'w') as dst:
            for info in src.infolist(): dst.writestr(info.filename, src.read(info.filename) + (b'bad' if info.filename == 'library.sqlite3' else b''))
        with self.assertRaises(bs.BackupError): bs.inspect(broken)

    def test_failed_restore_rolls_back_and_restart_recovers_interruption(self):
        bs.backup(self.database, self.archive)
        original = bs.apply_snapshot; count = 0
        def failing(*args):
            nonlocal count
            count += 1
            if count == 1:
                with closing(sqlite3.connect(self.tasks.path)) as db, db: db.execute('DELETE FROM tasks')
                raise OSError('simulated disk failure')
            return original(*args)
        with patch.object(bs, 'apply_snapshot', side_effect=failing):
            with self.assertRaisesRegex(bs.BackupError, 'rolled_back'): bs.restore(self.database, self.archive)
        self.assertEqual(self.open_tasks().get(self.task['id']), self.task)
        journal, safety = bs.journal_paths(self.database)
        bs.backup(self.database, safety); bs.atomic_json(journal, {'state': 'applying'})
        with closing(sqlite3.connect(self.tasks.path)) as db, db: db.execute('DELETE FROM tasks')
        self.assertTrue(bs.recover(self.database)['recovered'])
        self.assertEqual(self.open_tasks().get(self.task['id']), self.task)

    def test_wal_snapshot_includes_committed_records(self):
        with closing(sqlite3.connect(self.database)) as connection, connection:
            connection.execute('PRAGMA journal_mode=WAL')
            connection.execute("UPDATE sources SET title='WAL title'"); connection.commit()
            bs.backup(self.database, self.archive)
            with bs.validated(self.archive) as (folder, _), closing(sqlite3.connect(folder / 'library.sqlite3')) as db, db:
                self.assertEqual(db.execute('SELECT title FROM sources LIMIT 1').fetchone()[0], 'WAL title')

    def test_lf_crlf_bom_keep_normalized_evidence_checksum(self):
        text = '# Knowledge\n\nknowledge 中英路径 normalization\n'
        values = [text.encode(), text.replace('\n', '\r\n').encode(), b'\xef\xbb\xbf' + text.replace('\n', '\r\n').encode()]
        results = [self.service.import_file(f'换行 {index}.md', body) for index, body in enumerate(values)]
        self.assertEqual(len({r['document']['checksum'] for r in results}), 1)
        bs.backup(self.database, self.archive); bs.restore(self.database, self.archive)
        self.assertEqual(self.open_tasks().get(self.task['id'])['document']['checksum'], self.task['document']['checksum'])

    def test_symlink_and_duplicate_member_refused(self):
        bs.backup(self.database, self.archive)
        with zipfile.ZipFile(self.archive, 'a') as archive: archive.writestr('manifest.json', '{}')
        with self.assertRaises(bs.BackupError): bs.inspect(self.archive)
        if hasattr(Path, 'symlink_to'):
            try: (self.tasks.directory / 'unsafe.md').symlink_to(self.database)
            except OSError: return
            with self.assertRaisesRegex(bs.BackupError, 'storage_unsafe'): bs.backup(self.database, self.root / 'other.knwb')
