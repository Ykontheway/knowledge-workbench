"""D22 一致快照与可中断恢复。仅由已暂停服务的桌面宿主调用。"""
from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import sqlite3
import tempfile
import zipfile
from contextlib import ExitStack, closing, contextmanager
from datetime import UTC, datetime
from pathlib import Path, PurePosixPath, PureWindowsPath

from library_store import LibraryStore

MAX_TOTAL = 1024 * 1024 * 1024
MAX_FILE = 256 * 1024 * 1024
MAX_MEMBERS = 10000
MAX_MANIFEST = 2 * 1024 * 1024
DATABASES = {'library.sqlite3': None, 'managed/jobs.sqlite3': 'jobs', 'managed/tasks/tasks.sqlite3': 'tasks'}


class BackupError(Exception):
    pass


def digest(path):
    value = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            value.update(chunk)
    return value.hexdigest()


def atomic_json(path, value):
    temporary = path.with_suffix('.tmp')
    with temporary.open('w', encoding='utf-8') as stream:
        json.dump(value, stream, ensure_ascii=False)
        stream.flush(); os.fsync(stream.fileno())
    os.replace(temporary, path)
    sync_directory(path.parent)


def sync_directory(path):
    if os.name == 'nt': return
    descriptor = os.open(path, os.O_RDONLY)
    try: os.fsync(descriptor)
    finally: os.close(descriptor)


@contextmanager
def writer_lock(database):
    directory = database.parent / (database.name + '.workbench-imports')
    directory.mkdir(exist_ok=True)
    if directory.is_symlink() or directory.resolve() != directory or (directory / 'jobs.lock').is_symlink():
        raise BackupError('backup_storage_unsafe')
    with (directory / 'jobs.lock').open('a+b') as stream:
        try:
            if os.name == 'nt':
                import msvcrt
                stream.seek(0)
                if not stream.read(1):
                    stream.write(b'0'); stream.flush()
                stream.seek(0); msvcrt.locking(stream.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(stream.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            raise BackupError('backup_writer_busy') from None
        yield directory


def sqlite_copy(source, target):
    target.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(source.as_uri() + '?mode=ro', uri=True, timeout=3)) as src, closing(sqlite3.connect(target, timeout=3)) as dst:
        # backup() retries busy indefinitely by default; terminate boundedly.
        def progress(status, remaining, total):
            if status in (sqlite3.SQLITE_BUSY, sqlite3.SQLITE_LOCKED):
                raise BackupError('backup_database_busy')
        src.backup(dst, progress=progress)


def summary(folder):
    main = folder / 'library.sqlite3'
    store = LibraryStore(main)
    counts = {}
    for name, table in DATABASES.items():
        path = folder / name
        if not path.exists():
            if table: counts[table] = 0
            continue
        with closing(sqlite3.connect(path.as_uri() + '?mode=ro', uri=True)) as db:
            if db.execute('PRAGMA integrity_check').fetchone()[0] != 'ok' or db.execute('PRAGMA foreign_key_check').fetchone():
                raise BackupError('backup_database_invalid')
            tables = [table] if table else ['sources', 'documents', 'knowledge_units']
            for key in tables:
                counts[key] = db.execute(f'SELECT count(*) FROM {key}').fetchone()[0]
            if table:
                columns = {row[1] for row in db.execute(f'PRAGMA table_info({table})')}
                required = {'id', 'library_id', 'result', 'status'} | ({'revision', 'payload'} if table == 'tasks' else {'body', 'fingerprint', 'filename'})
                if not required.issubset(columns): raise BackupError('backup_database_invalid')
                for identifier, result in db.execute(f'SELECT id,result FROM {table} WHERE result IS NOT NULL'):
                    document = json.loads(result).get('document')
                    if document:
                        with closing(store.connect()) as library:
                            row = library.execute('SELECT checksum FROM documents WHERE id=?', (document['id'].replace('-', ''),)).fetchone()
                        if row is None or row[0] != document['checksum']:
                            raise BackupError('backup_evidence_invalid')
            if table == 'jobs':
                for body, fingerprint in db.execute('SELECT body,fingerprint FROM jobs'):
                    if hashlib.sha256(body).hexdigest() != fingerprint: raise BackupError('backup_payload_invalid')
            if table == 'tasks' and db.execute("SELECT 1 FROM sqlite_master WHERE name='chats'").fetchone():
                from chat_contract import validate_session
                counts['chats'] = db.execute('SELECT count(*) FROM chats').fetchone()[0]
                for payload, in db.execute('SELECT payload FROM chats'):
                    try: validate_session(json.loads(payload))
                    except Exception: raise BackupError('backup_payload_invalid') from None
    return counts


def snapshot(database, output, directory):
    store = LibraryStore(database)
    resolved_output = output.resolve()
    if resolved_output == database or directory in resolved_output.parents or resolved_output.parent == database.parent:
        raise BackupError('backup_destination_unsafe')
    with tempfile.TemporaryDirectory(prefix='knowledge-snapshot-') as temporary, ExitStack() as locks:
        folder = Path(temporary)
        sources = {'library.sqlite3': database, 'managed/jobs.sqlite3': directory / 'jobs.sqlite3', 'managed/tasks/tasks.sqlite3': directory / 'tasks/tasks.sqlite3'}
        # All writers are reserved before any database is copied, including WAL writers.
        for source in sources.values():
            if not source.exists(): continue
            if source.is_symlink(): raise BackupError('backup_storage_unsafe')
            db = locks.enter_context(closing(sqlite3.connect(source, timeout=3)))
            db.execute('BEGIN IMMEDIATE')
        for name, source in sources.items():
            if source.exists():
                sqlite_copy(source, folder / name)
                with closing(sqlite3.connect(folder / name)) as snapshot_db:
                    snapshot_db.execute('PRAGMA journal_mode=DELETE')
        total, members = 0, 0
        for source in directory.rglob('*'):
            if source.is_symlink(): raise BackupError('backup_storage_unsafe')
            if not source.is_file(): continue
            relative = source.relative_to(directory).as_posix()
            if source.name == 'jobs.lock' or source.name.endswith(('.sqlite3', '.sqlite3-wal', '.sqlite3-shm', '.sqlite3-journal')): continue
            size = source.stat().st_size; total += size; members += 1
            if size > MAX_FILE or total > MAX_TOTAL or members > MAX_MEMBERS: raise BackupError('backup_too_large')
            target = folder / 'managed' / relative; target.parent.mkdir(parents=True, exist_ok=True); shutil.copyfile(source, target)
        counts = summary(folder)
        files = {p.relative_to(folder).as_posix(): {'sha256': digest(p), 'bytes': p.stat().st_size} for p in folder.rglob('*') if p.is_file()}
        if len(files) + 1 > MAX_MEMBERS or any(v['bytes'] > MAX_FILE for v in files.values()): raise BackupError('backup_too_large')
        manifest = dict(schemaVersion=1, format='knowledge-workbench', coreVersion='0.1.0', createdAt=datetime.now(UTC).isoformat(), libraryId=store.library_id, managedRoot=str(directory), counts=counts, files=files)
        manifest_bytes = json.dumps(manifest, ensure_ascii=False).encode('utf-8')
        if len(manifest_bytes) > min(MAX_MANIFEST, MAX_FILE) or sum(v['bytes'] for v in files.values()) + len(manifest_bytes) > MAX_TOTAL:
            raise BackupError('backup_too_large')
        output.parent.mkdir(parents=True, exist_ok=True)
        fd, staging = tempfile.mkstemp(prefix='.knowledge-backup-', dir=output.parent); os.close(fd)
        try:
            with zipfile.ZipFile(staging, 'w', compression=zipfile.ZIP_STORED) as archive:
                archive.writestr('manifest.json', manifest_bytes)
                for name in files: archive.write(folder / name, name)
            with open(staging, 'r+b') as stream: os.fsync(stream.fileno())
            os.replace(staging, output)
            sync_directory(output.parent)
        finally:
            Path(staging).unlink(missing_ok=True)
        return public_summary(manifest)


def public_summary(manifest):
    return {k: manifest[k] for k in ('schemaVersion', 'coreVersion', 'createdAt', 'counts')}


@contextmanager
def validated(archive_path):
    try:
        with zipfile.ZipFile(archive_path) as archive, tempfile.TemporaryDirectory(prefix='knowledge-inspect-') as temporary:
            infos = archive.infolist(); names = [i.filename for i in infos]
            if len(names) != len(set(names)) or len(names) > MAX_MEMBERS or 'manifest.json' not in names: raise ValueError()
            if sum(i.file_size for i in infos) > MAX_TOTAL: raise ValueError()
            for info in infos:
                name = info.filename
                if (info.is_dir() or info.file_size > MAX_FILE or info.compress_type != zipfile.ZIP_STORED or info.flag_bits & 1
                        or (info.external_attr >> 16) & 0o170000 == 0o120000
                        or '\\' in name or ':' in name or str(PurePosixPath(name)) != name or name.startswith('/')
                        or any(part in ('..', '.') for part in PurePosixPath(name).parts)
                        or (name not in ('manifest.json', 'library.sqlite3') and not name.startswith('managed/'))): raise ValueError()
            if archive.getinfo('manifest.json').file_size > MAX_MANIFEST: raise ValueError()
            manifest = json.loads(archive.read('manifest.json'))
            if manifest['schemaVersion'] != 1 or manifest['coreVersion'] != '0.1.0' or manifest['format'] != 'knowledge-workbench': raise ValueError()
            if set(manifest['files']) != set(names) - {'manifest.json'} or 'library.sqlite3' not in manifest['files']: raise ValueError()
            if not isinstance(manifest['managedRoot'], str) or not isinstance(manifest['libraryId'], str): raise ValueError()
            if not (PurePosixPath(manifest['managedRoot']).is_absolute() or PureWindowsPath(manifest['managedRoot']).is_absolute()) or not re.fullmatch(r'[0-9a-f]{64}', manifest['libraryId']): raise ValueError()
            datetime.fromisoformat(manifest['createdAt'])
            folder = Path(temporary)
            for name, expected in manifest['files'].items():
                if name.endswith(('jobs.lock', '-wal', '-shm', '-journal')): raise ValueError()
                target = folder / name; target.parent.mkdir(parents=True, exist_ok=True)
                with archive.open(name) as src, target.open('wb') as dst: shutil.copyfileobj(src, dst, 1024 * 1024)
                if target.stat().st_size != expected['bytes'] or digest(target) != expected['sha256']: raise ValueError()
            if summary(folder) != manifest['counts']: raise ValueError()
            yield folder, manifest
    except BackupError:
        raise
    except (OSError, ValueError, KeyError, TypeError, sqlite3.Error, zipfile.BadZipFile, RuntimeError):
        raise BackupError('backup_invalid') from None


def inspect(archive_path):
    with validated(archive_path) as (_, manifest): return public_summary(manifest)


def rebind(folder, manifest, database, directory):
    identity = LibraryStore(database).library_id
    oldroot, newroot = manifest['managedRoot'], str(directory)
    # Both Windows and POSIX backups use explicit root mappings; hashes/text are unchanged.
    def locator(value):
        for separator in ('/', '\\'):
            if value.startswith(oldroot + separator): return newroot + os.sep + value[len(oldroot) + 1:].replace('\\', os.sep).replace('/', os.sep)
        return value
    with closing(sqlite3.connect(folder / 'library.sqlite3')) as db, db:
        for table, column in [('sources', 'uri'), ('documents', 'locator')]:
            for identifier, value in db.execute(f'SELECT id,{column} FROM {table}').fetchall():
                if locator(value) != value: db.execute(f'UPDATE {table} SET {column}=? WHERE id=?', (locator(value), identifier))
    def result_ids(value):
        if isinstance(value, dict):
            for key in ('libraryId', 'library_id'):
                if key in value: value[key] = identity
            if isinstance(value.get('library'), dict): value['library']['id'] = identity
            for item in value.values(): result_ids(item)
        elif isinstance(value, list):
            for item in value: result_ids(item)
    for name, table in DATABASES.items():
        if table is None or not (folder / name).exists(): continue
        with closing(sqlite3.connect(folder / name)) as db, db:
            for identifier, result in db.execute(f'SELECT id,result FROM {table}').fetchall():
                encoded = None
                if result:
                    value = json.loads(result); result_ids(value); encoded = json.dumps(value, ensure_ascii=False)
                db.execute(f'UPDATE {table} SET library_id=?,result=? WHERE id=?', (identity, encoded, identifier))
            if table == 'tasks' and db.execute("SELECT 1 FROM sqlite_master WHERE name='chats'").fetchone():
                db.execute('UPDATE chats SET library_id=?', (identity,))
                db.execute('UPDATE chat_settings SET library_id=?', (identity,))


def apply_snapshot(archive_path, database, directory):
    with validated(archive_path) as (folder, manifest):
        rebind(folder, manifest, database, directory)
        # sqlite backup writes the existing inode so live read-only MCP identities survive.
        sqlite_copy(folder / 'library.sqlite3', database)
        for child in directory.iterdir():
            if child.name == 'jobs.lock': continue
            if child.is_symlink(): raise BackupError('backup_storage_unsafe')
            if child.is_dir(): shutil.rmtree(child)
            else: child.unlink()
        managed = folder / 'managed'
        if managed.exists():
            for child in managed.iterdir():
                if child.is_dir(): shutil.copytree(child, directory / child.name)
                else: shutil.copyfile(child, directory / child.name)
        # Persist managed records before clearing the rollback journal.
        for file in directory.rglob('*'):
            if file.is_file():
                with file.open('r+b') as stream: os.fsync(stream.fileno())
        sync_directory(directory)


def journal_paths(database):
    # Safety files live outside the managed subtree and are never included recursively.
    return database.parent / '.knowledge-restore.json', database.parent.parent / '.knowledge-recovery.knwb'


def recover_locked(database, directory):
    journal, safety = journal_paths(database)
    if not journal.exists(): return False
    if journal.is_symlink() or safety.is_symlink(): raise BackupError('backup_recovery_failed')
    apply_snapshot(safety, database, directory)
    journal.unlink(); safety.unlink(missing_ok=True)
    sync_directory(journal.parent)
    return True


def backup(database, output):
    database = database.resolve(strict=True); output = output.absolute()
    with writer_lock(database) as directory:
        recover_locked(database, directory)
        return snapshot(database, output, directory)


def restore(database, archive_path):
    # Validate the complete candidate before touching or pausing any live data.
    report = inspect(archive_path)
    database = database.resolve(strict=True)
    with writer_lock(database) as directory:
        recover_locked(database, directory)
        journal, safety = journal_paths(database)
        snapshot(database, safety, directory)
        atomic_json(journal, {'schemaVersion': 1, 'state': 'applying'})
        try:
            apply_snapshot(archive_path, database, directory)
        except Exception:
            recover_locked(database, directory)
            raise BackupError('backup_restore_rolled_back') from None
        journal.unlink(); safety.unlink(missing_ok=True)
        sync_directory(journal.parent)
    return {**report, 'status': 'restored'}


def recover(database):
    database = database.resolve(strict=True)
    with writer_lock(database) as directory:
        return {'schemaVersion': 1, 'recovered': recover_locked(database, directory)}
