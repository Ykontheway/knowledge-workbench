"""工作台 D3 的只读列表投影；固定启动时绑定的资料库，不初始化 schema。"""

from __future__ import annotations

import hashlib
import re
import sqlite3
from contextlib import closing
from datetime import UTC, datetime
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit
from uuid import UUID


class LibraryError(Exception):
    def __init__(self, code: str, status: int = 503):
        self.code, self.status = code, status
        super().__init__(code)


def display_locator(value: str) -> str:
    """列表只展示位置；URL 不携带凭据、查询参数或 fragment。"""
    try:
        parsed = urlsplit(value)
        if parsed.netloc:
            value = urlunsplit((parsed.scheme, parsed.netloc.rsplit("@", 1)[-1], parsed.path, "", ""))
    except ValueError:
        return "（位置不可展示）"
    return value[:4096]


class LibraryStore:
    def __init__(self, database: Path):
        self.path = database.expanduser().resolve(strict=True)
        self.file_identity = self._identity()
        self.library_id = hashlib.sha256(
            f"{self.path}:{self.file_identity}".encode("utf-8")
        ).hexdigest()
        with closing(self.connect()) as connection:
            required = {
                "sources": {"id", "kind", "uri", "title", "created_at"},
                "documents": {"id", "source_id", "locator", "content_type", "checksum", "ingested_at"},
                "knowledge_units": {"id", "document_id"},
            }
            for table, columns in required.items():
                found = {row[1] for row in connection.execute(f"PRAGMA table_info({table})")}
                if not columns.issubset(found):
                    raise LibraryError("library_schema_incompatible")

    def _identity(self) -> tuple[int, int]:
        stat = self.path.stat()
        if not self.path.is_file():
            raise LibraryError("library_unavailable")
        return stat.st_dev, stat.st_ino

    def check_identity(self) -> None:
        try:
            if self._identity() != self.file_identity:
                raise LibraryError("library_changed", 409)
        except OSError:
            raise LibraryError("library_unavailable") from None

    def connect(self) -> sqlite3.Connection:
        self.check_identity()
        connection = sqlite3.connect(self.path.as_uri() + "?mode=ro", uri=True, timeout=2)
        try:
            connection.row_factory = sqlite3.Row
            connection.execute("PRAGMA query_only=ON")
            self.check_identity()
            return connection
        except Exception:
            connection.close()
            raise

    def page(self, resource: str, limit: int, offset: int, source_id: str | None = None) -> dict:
        if resource not in ("sources", "documents") or type(limit) is not int or not 1 <= limit <= 100 or type(offset) is not int or not 0 <= offset <= 100_000:
            raise LibraryError("library_invalid_query", 400)
        if source_id is not None and (resource != "documents" or not re.fullmatch(r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}", source_id)):
            raise LibraryError("library_invalid_query", 400)
        try:
            source_hex = UUID(source_id).hex if source_id else None
        except ValueError:
            raise LibraryError("library_invalid_query", 400) from None
        try:
            with closing(self.connect()) as connection:
                # count 和当前页共享同一个 SQLite 读取事务。
                connection.execute("BEGIN")
                source_count = connection.execute("SELECT count(*) FROM sources").fetchone()[0]
                document_count = connection.execute("SELECT count(*) FROM documents").fetchone()[0]
                if source_hex and connection.execute("SELECT 1 FROM sources WHERE id=?", (source_hex,)).fetchone() is None:
                    raise LibraryError("library_source_not_found", 404)
                if resource == "sources":
                    total = source_count
                    rows = connection.execute("""
                        SELECT s.id, s.kind, s.uri, s.title, s.created_at,
                               (SELECT count(*) FROM documents d WHERE d.source_id=s.id) AS version_count
                        FROM sources s ORDER BY lower(coalesce(s.title,s.uri)), s.uri, s.id
                        LIMIT ? OFFSET ?
                    """, (limit, offset)).fetchall()
                    items = [{"id": str(UUID(row["id"])), "kind": row["kind"],
                              "title": (row["title"] or "未命名来源")[:512], "uri": display_locator(row["uri"]),
                              "createdAt": row["created_at"], "versionCount": row["version_count"]} for row in rows]
                else:
                    where = "WHERE d.source_id=?" if source_hex else ""
                    parameters = (source_hex,) if source_hex else ()
                    total = connection.execute(f"SELECT count(*) FROM documents d {where}", parameters).fetchone()[0]
                    rows = connection.execute(f"""
                        SELECT d.id,d.source_id,d.locator,d.content_type,d.checksum,d.ingested_at,
                               s.title,s.uri,
                               (SELECT count(*) FROM knowledge_units u WHERE u.document_id=d.id) AS unit_count
                        FROM documents d JOIN sources s ON s.id=d.source_id {where}
                        ORDER BY d.ingested_at DESC,d.id LIMIT ? OFFSET ?
                    """, (*parameters, limit, offset)).fetchall()
                    items = [{"id": str(UUID(row["id"])), "sourceId": str(UUID(row["source_id"])),
                              "sourceTitle": (row["title"] or "未命名来源")[:512],
                              "locator": display_locator(row["locator"]), "contentType": row["content_type"],
                              "checksum": row["checksum"], "ingestedAt": row["ingested_at"],
                              "unitCount": row["unit_count"]} for row in rows]
                self.check_identity()
                return {"schemaVersion": 1, "resource": resource, "library": {
                    "id": self.library_id, "mode": "live", "label": self.path.name,
                    "databasePath": str(self.path), "sourceCount": source_count, "documentCount": document_count,
                    "capturedAt": datetime.now(UTC).isoformat(),
                }, "items": items, "total": total, "limit": limit, "offset": offset, "sourceId": str(UUID(source_id)) if source_id else None}
        except (sqlite3.Error, ValueError, OSError):
            raise LibraryError("library_read_failed") from None
