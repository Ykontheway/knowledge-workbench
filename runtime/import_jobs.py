"""D5 串行导入记录：持久状态、同一请求幂等、明确安全的失败重试。"""
from __future__ import annotations

import hashlib
import json
import os
import sqlite3
from contextlib import closing
from datetime import UTC, datetime
from pathlib import Path
from threading import Lock
from uuid import UUID

from import_service import ImportService, MAX_BYTES, validate_filename, validate_body
from library_store import LibraryError, LibraryStore

POLICIES = ("version", "skip")
SAFE_RETRY = {"import_busy", "import_storage_unavailable"}
INVALID_CONTENT = {"import_encoding_invalid", "import_content_empty_or_binary", "import_too_large"}


def job_id(value: str) -> str:
    try:
        if str(UUID(value)) != value:
            raise ValueError()
        return value
    except (ValueError, AttributeError):
        raise LibraryError("import_job_invalid", 400) from None


class ImportJobs:
    def __init__(self, store: LibraryStore, importer: ImportService | None):
        self.store, self.importer = store, importer
        self.directory = store.path.parent / (store.path.name + ".workbench-imports")
        self.path = self.directory / "jobs.sqlite3"
        self.lock = Lock()
        self.writer = None
        if importer is not None:
            self._check_paths()
            self.directory.mkdir(exist_ok=True)
            lock_path = self.directory / "jobs.lock"
            if lock_path.is_symlink():
                raise LibraryError("import_storage_unavailable")
            self.writer = lock_path.open("a+b")
            try:
                if os.name == "nt":
                    import msvcrt
                    self.writer.seek(0)
                    if not self.writer.read(1):
                        self.writer.write(b"0"); self.writer.flush()
                    self.writer.seek(0)
                    msvcrt.locking(self.writer.fileno(), msvcrt.LK_NBLCK, 1)
                else:
                    import fcntl
                    fcntl.flock(self.writer.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
                with closing(self.connect(write=True)) as db, db:
                    db.execute("""CREATE TABLE IF NOT EXISTS jobs (
                        id TEXT PRIMARY KEY, library_id TEXT NOT NULL, filename TEXT NOT NULL,
                        policy TEXT NOT NULL, body BLOB NOT NULL, fingerprint TEXT NOT NULL,
                        status TEXT NOT NULL, attempts INTEGER NOT NULL, error TEXT,
                        result TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)""")
                    # 独占写宿主锁后才处理上次中断；不猜测上游多事务结果。
                    db.execute("UPDATE jobs SET status='unconfirmed',error='import_interrupted',updated_at=? WHERE status='processing'", (self.now(),))
            except Exception:
                self.close()
                raise LibraryError("import_jobs_unavailable") from None

    def close(self):
        if self.writer is not None:
            self.writer.close(); self.writer = None

    @staticmethod
    def now():
        return datetime.now(UTC).isoformat()

    def _check_paths(self):
        self.store.check_identity()
        if self.directory.is_symlink() or self.path.is_symlink() or self.directory.resolve() != self.directory:
            raise LibraryError("import_storage_unavailable")

    def connect(self, write=False):
        self._check_paths()
        if write:
            db = sqlite3.connect(self.path, timeout=2)
        else:
            db = sqlite3.connect(self.path.as_uri() + "?mode=ro", uri=True, timeout=2)
        db.row_factory = sqlite3.Row
        return db

    def project(self, row):
        return {"schemaVersion": 1, "id": row["id"], "libraryId": row["library_id"],
                "filename": row["filename"], "bytes": len(row["body"]), "policy": row["policy"],
                "status": row["status"], "attempts": row["attempts"], "error": row["error"],
                "retryable": row["status"] == "failed" and row["error"] in SAFE_RETRY,
                "result": json.loads(row["result"]) if row["result"] else None,
                "createdAt": row["created_at"], "updatedAt": row["updated_at"]}

    def get(self, identifier):
        identifier = job_id(identifier)
        if not self.path.exists():
            raise LibraryError("import_job_not_found", 404)
        try:
            with closing(self.connect()) as db:
                row = db.execute("SELECT * FROM jobs WHERE id=? AND library_id=?", (identifier, self.store.library_id)).fetchone()
            if row is None:
                raise LibraryError("import_job_not_found", 404)
            return self.project(row)
        except sqlite3.Error:
            raise LibraryError("import_jobs_unavailable") from None

    def page(self):
        self._check_paths()
        if not self.path.exists():
            return {"schemaVersion": 1, "libraryId": self.store.library_id, "items": [], "total": 0}
        try:
            with closing(self.connect()) as db:
                db.execute("BEGIN")
                rows = db.execute("SELECT * FROM jobs WHERE library_id=? ORDER BY created_at DESC,id DESC LIMIT 10", (self.store.library_id,)).fetchall()
                total = db.execute("SELECT count(*) FROM jobs WHERE library_id=?", (self.store.library_id,)).fetchone()[0]
            return {"schemaVersion": 1, "libraryId": self.store.library_id, "items": [self.project(row) for row in rows], "total": total}
        except sqlite3.Error:
            raise LibraryError("import_jobs_unavailable") from None

    def create(self, identifier, filename, policy, body):
        identifier, filename = job_id(identifier), validate_filename(filename)
        if policy not in POLICIES:
            raise LibraryError("import_policy_invalid", 400)
        if not body or len(body) > MAX_BYTES:
            raise LibraryError("import_too_large", 413)
        if self.importer is None:
            raise LibraryError("import_disabled", 403)
        if not self.lock.acquire(blocking=False):
            # 同一请求仍可读取处理状态；其他请求稍后由用户重新提交。
            try:
                with closing(self.connect()) as db:
                    row = db.execute("SELECT * FROM jobs WHERE id=?", (identifier,)).fetchone()
                if row is None:
                    raise LibraryError("import_busy", 409)
                if (row["library_id"], row["filename"], row["policy"], row["fingerprint"]) != (self.store.library_id, filename, policy, hashlib.sha256(body).hexdigest()):
                    raise LibraryError("import_request_conflict", 409)
                return self.project(row)
            except LibraryError:
                raise
        try:
            with closing(self.connect(write=True)) as db, db:
                row = db.execute("SELECT * FROM jobs WHERE id=?", (identifier,)).fetchone()
                fingerprint = hashlib.sha256(body).hexdigest()
                if row is not None:
                    if (row["library_id"], row["filename"], row["policy"], row["fingerprint"]) != (self.store.library_id, filename, policy, fingerprint):
                        raise LibraryError("import_request_conflict", 409)
                    return self.project(row)
                now = self.now()
                db.execute("INSERT INTO jobs VALUES (?,?,?,?,?,?,'processing',1,NULL,NULL,?,?)",
                           (identifier, self.store.library_id, filename, policy, body, fingerprint, now, now))
            return self._execute(identifier, filename, policy, body)
        finally:
            self.lock.release()

    def retry(self, identifier, expected_attempt):
        if self.importer is None:
            raise LibraryError("import_disabled", 403)
        if not self.lock.acquire(blocking=False):
            raise LibraryError("import_busy", 409)
        try:
            previous = self.get(identifier)
            # 重放同一次重试请求不会再写入；新一次重试必须带最新尝试次数。
            if previous["attempts"] != expected_attempt or previous["status"] in ("completed", "skipped"):
                return previous
            if not previous["retryable"]:
                raise LibraryError("import_retry_unsafe", 409)
            with closing(self.connect(write=True)) as db, db:
                row = db.execute("SELECT * FROM jobs WHERE id=?", (identifier,)).fetchone()
                body = bytes(row["body"])
                if hashlib.sha256(body).hexdigest() != row["fingerprint"]:
                    raise LibraryError("import_payload_changed", 409)
                db.execute("UPDATE jobs SET status='processing',attempts=attempts+1,error=NULL,updated_at=? WHERE id=?", (self.now(), identifier))
            return self._execute(identifier, row["filename"], row["policy"], body)
        finally:
            self.lock.release()

    def _existing(self, filename, size):
        target = self.directory / hashlib.sha256(filename.encode()).hexdigest() / filename
        with closing(self.store.connect()) as db:
            row = db.execute("""SELECT d.*,(SELECT count(*) FROM knowledge_units u WHERE u.document_id=d.id) AS units
                FROM documents d WHERE locator=? ORDER BY ingested_at DESC,id DESC LIMIT 1""", (str(target),)).fetchone()
        if row is None:
            return None
        current = self.importer.library.lifecycle.snapshot(source_id=UUID(row["source_id"])).sources
        if not current or current[0].head is None:
            raise LibraryError("import_result_unconfirmed")
        head = current[0].head
        return {"schemaVersion": 1, "status": "completed", "filename": filename, "bytes": size,
                "library": self.store.page("sources", 1, 0)["library"],
                "document": {"id": str(head.id), "sourceId": str(head.source_id),
                             "checksum": head.checksum, "contentType": head.content_type.value, "unitCount": len(current[0].units),
                             "created": False, "reverted": False}}

    def _execute(self, identifier, filename, policy, body):
        status, error, result = "completed", None, None
        try:
            validate_body(body)
            # skip 策略保留已有文件，不调用上游，不改变版本或原文。
            if policy == "skip":
                result = self._existing(filename, len(body))
            if result is not None:
                status = "skipped"
            else:
                result = self.importer.import_file(filename, body)
        except LibraryError as exc:
            error = exc.code
            status = "failed" if error in SAFE_RETRY | INVALID_CONTENT else "unconfirmed"
        except Exception:
            status, error = "unconfirmed", "import_result_unconfirmed"
        with closing(self.connect(write=True)) as db, db:
            db.execute("UPDATE jobs SET status=?,error=?,result=?,updated_at=? WHERE id=?",
                       (status, error, json.dumps(result, ensure_ascii=False) if result else None, self.now(), identifier))
        return self.get(identifier)
