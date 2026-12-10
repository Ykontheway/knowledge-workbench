"""D10 固定两个版本，复用包内 compare_documents，补足已校验的段落原文。"""
from __future__ import annotations
import hashlib
import json
import re
import secrets
from uuid import UUID
from fastapi import Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.security import HTTPBearer
from sqlalchemy import select
from knowledge.api.management_service import ManagementService, ManagementReadError
from knowledge.mcp.service import McpReadOnlyService, McpReadError
from knowledge.mcp.models import CompareDocumentsInput
from knowledge.storage.tables import DocumentRow, KnowledgeUnitRow, SourceRow
from library_store import LibraryStore, LibraryError

MAX_DIFF_BYTES = 2 * 1024 * 1024
MAX_DIFF_UNITS = 10000
MAX_COMPARE_WORK = 4_000_000
UUID_PATTERN = r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}"

def checked_versions(session, old_id, new_id, old_checksum, new_checksum):
    old = session.get(DocumentRow, old_id); new = session.get(DocumentRow, new_id)
    if old is None or new is None:
        raise LibraryError("diff_version_unavailable", 404)
    if old.checksum != old_checksum or new.checksum != new_checksum or old.source_id != new.source_id:
        raise LibraryError("diff_version_mismatch", 409)
    return old, new

def read_diff(store, manager, comparator, old_id, new_id, old_checksum, new_checksum, limit=10, offset=0):
    store.check_identity()
    # compare_documents 本身只读；先限制两侧单元、正文与相似度计算量。
    with manager.read_session() as session:
        old, new = checked_versions(session, old_id, new_id, old_checksum, new_checksum)
        by_document = {}
        for document in (old, new):
            rows = session.scalars(select(KnowledgeUnitRow).where(KnowledgeUnitRow.document_id == document.id).order_by(KnowledgeUnitRow.ordinal).limit(MAX_DIFF_UNITS + 1)).all()
            if len(rows) > MAX_DIFF_UNITS or sum(len(row.text.encode()) for row in rows) > MAX_DIFF_BYTES:
                raise LibraryError("diff_too_large", 413)
            by_document[document.id] = {row.lineage_id or row.id: row for row in rows}
            if len(by_document[document.id]) != len(rows):
                raise LibraryError("diff_integrity_failed", 409)
        work = 0
        for lineage, before in by_document[old.id].items():
            after = by_document[new.id].get(lineage)
            if after is not None and before.text != after.text:
                work += len(before.text) * len(after.text)
        if work > MAX_COMPARE_WORK:
            raise LibraryError("diff_too_large", 413)
    diff = comparator.compare_documents(CompareDocumentsInput(old_document_id=old_id, new_document_id=new_id, limit=limit, offset=offset))
    with manager.read_session() as session:
        old, new = checked_versions(session, old_id, new_id, old_checksum, new_checksum)
        if (diff.old_document_id, diff.new_document_id, diff.source_id) != (old.id, new.id, new.source_id):
            raise LibraryError("diff_integrity_failed", 409)
        source = session.get(SourceRow, new.source_id)
        def document_data(row):
            return {"id": str(row.id), "sourceId": str(row.source_id), "checksum": row.checksum,
                    "ingestedAt": row.ingested_at, "title": (source.title or "未命名来源")[:512]}
        def side(dto, document):
            if dto is None:
                return None
            row = session.get(KnowledgeUnitRow, dto.unit_id)
            if (row is None or row.document_id != document.id or dto.document_id != document.id or dto.source_id != document.source_id
                    or (row.lineage_id or row.id) != dto.lineage_id or row.ordinal != dto.ordinal
                    or (row.start_char, row.end_char) != (dto.start_char, dto.end_char)
                    or len(row.text) != row.end_char - row.start_char
                    or hashlib.sha256(row.text.encode()).hexdigest() != dto.content_hash
                    or not isinstance(row.section_path, list) or any(not isinstance(p, str) for p in row.section_path)):
                raise LibraryError("diff_integrity_failed", 409)
            return {"unitId": str(dto.unit_id), "documentId": str(document.id), "lineageId": str(dto.lineage_id),
                    "ordinal": dto.ordinal, "startChar": dto.start_char, "endChar": dto.end_char,
                    "contentHash": dto.content_hash, "text": row.text, "sectionPath": [p[:512] for p in row.section_path[:32]]}
        changes = [{"kind": c.kind.value, "lineageId": str(c.lineage_id), "old": side(c.old, old), "new": side(c.new, new)} for c in diff.changes.items]
        result = {"schemaVersion": 1, "sourceId": str(diff.source_id), "oldDocument": document_data(old), "newDocument": document_data(new),
                  "counts": diff.counts.model_dump(mode="json"), "items": changes, "total": diff.changes.total, "limit": limit, "offset": offset}
    result["library"] = store.page("sources", 1, 0)["library"]
    store.check_identity()
    if len(json.dumps(result, ensure_ascii=False).encode()) > MAX_DIFF_BYTES:
        raise LibraryError("diff_too_large", 413)
    return result

def add_diff_routes(app, store: LibraryStore, library, api_key: str):
    manager = ManagementService(library)
    # 该只读 service 不依赖 MCP SDK；沿用包提供的 session factory。
    comparator = McpReadOnlyService(library._session_factory)
    bearer = HTTPBearer(auto_error=False)
    def authorize(credentials=Depends(bearer)):
        if credentials is None or not secrets.compare_digest(credentials.credentials, api_key):
            raise HTTPException(401, detail="diff_unauthorized")
    @app.get("/v1/workbench/diff/{new_document_id}", dependencies=[Depends(authorize)])
    def compare(new_document_id: str, request: Request):
        try:
            pairs = list(request.query_params.multi_items()); v = dict(pairs)
            if (not re.fullmatch(UUID_PATTERN, new_document_id) or len(pairs) != 6 or set(v) != {"old_document_id", "old_checksum", "new_checksum", "library_id", "limit", "offset"}
                    or not re.fullmatch(UUID_PATTERN, v["old_document_id"])
                    or any(not re.fullmatch(r"[0-9a-f]{64}", v[k]) for k in ("old_checksum", "new_checksum", "library_id"))
                    or any(not re.fullmatch(r"0|[1-9][0-9]{0,5}", v[k]) for k in ("limit", "offset"))
                    or not 1 <= int(v["limit"]) <= 100 or int(v["offset"]) > 100000
                    or request.headers.get("transfer-encoding") or request.headers.get("content-length", "0") != "0"):
                raise LibraryError("diff_invalid_reference", 400)
            if v["library_id"] != store.library_id:
                raise LibraryError("diff_library_changed", 409)
            return JSONResponse(read_diff(store, manager, comparator, UUID(v["old_document_id"]), UUID(new_document_id), v["old_checksum"], v["new_checksum"], int(v["limit"]), int(v["offset"])), headers={"Cache-Control": "no-store"})
        except (ManagementReadError, McpReadError) as error:
            return JSONResponse({"error": "diff_version_unavailable" if error.status in (404, 410) else "diff_integrity_failed"}, status_code=error.status, headers={"Cache-Control": "no-store"})
        except LibraryError as error:
            return JSONResponse({"error": error.code}, status_code=error.status, headers={"Cache-Control": "no-store"})
        except Exception:
            return JSONResponse({"error": "diff_read_failed"}, status_code=503, headers={"Cache-Control": "no-store"})
