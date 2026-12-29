"""D9 历史浏览：只读发布记录，复用上游 document/lineage 分页和状态规则。"""
from __future__ import annotations
import hashlib
import json
import re
import secrets
from uuid import UUID
from fastapi import Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.security import HTTPBearer
from sqlalchemy import select, func
from knowledge.api.management_service import ManagementService, ManagementReadError
from knowledge.api.management_models import PageQuery
from knowledge.domain import RevisionEntityType
from knowledge.storage.repository import DocumentRepository, KnowledgeUnitRepository, RevisionRepository
from knowledge.storage.tables import DocumentRow, KnowledgeUnitRow, RevisionRow
from knowledge.lifecycle.status import build_timeline, head_at, first_published_at, resolve_status, stale_mark_at
from library_store import LibraryError, LibraryStore

MAX_HISTORY_BYTES = 2 * 1024 * 1024
MAX_HISTORY_ROWS = 10000
UUID_PATTERN = r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}"

def read_history(store, manager, identifier, checksum, resource, limit=20, offset=0, lineage=None):
    store.check_identity()
    query = PageQuery(limit=limit, offset=offset)
    anchor = manager.document(identifier, query if resource == "units" else PageQuery(limit=1, offset=0))
    if anchor.checksum != checksum:
        raise LibraryError("history_version_mismatch", 409)
    upstream = manager.lineage(lineage, query).versions if resource == "lineage" else anchor.units
    with manager.read_session() as session:
        docs = DocumentRepository(session)
        units = KnowledgeUnitRepository(session)
        revisions = RevisionRepository(session)
        # 元数据与发布时间线共享只读事务；禁止回填/物化、禁止把导入最新当作 head。
        source_id = anchor.source_id
        for statement in (select(func.count()).select_from(DocumentRow).where(DocumentRow.source_id == source_id),
                          select(func.count()).select_from(RevisionRow).where(RevisionRow.entity_id == source_id)):
            if session.scalar(statement) > MAX_HISTORY_ROWS:
                raise LibraryError("history_too_large", 413)
        documents = docs.list_by_source(source_id)
        by_id = {d.id: d for d in documents}
        if identifier not in by_id or by_id[identifier].checksum != checksum:
            raise LibraryError("history_version_mismatch", 409)
        timeline = build_timeline(documents, revisions.list_for(RevisionEntityType.SOURCE, source_id))
        if any(p.document_id not in by_id for p in timeline):
            raise LibraryError("history_integrity_failed", 409)
        head = head_at(timeline)
        if head and session.scalar(select(func.count()).select_from(KnowledgeUnitRow).where(KnowledgeUnitRow.document_id == head.document_id)) > MAX_HISTORY_ROWS:
            raise LibraryError("history_too_large", 413)
        head_lineages = {u.lineage_id for u in units.list_by_document(head.document_id)} if head else set()
        def relation(doc_id):
            return "current" if head and doc_id == head.document_id else "historical" if first_published_at(timeline, doc_id) else "unpublished"
        def document_item(d):
            published = first_published_at(timeline, d.id)
            return {"documentId": str(d.id), "sourceId": str(source_id), "checksum": d.checksum,
                    "ingestedAt": d.ingested_at.isoformat(), "publishedAt": published.isoformat() if published else None,
                    "relation": relation(d.id)}
        if resource == "versions":
            ordered = sorted(documents, key=lambda d: (d.ingested_at, str(d.id)))
            total = len(ordered)
            items = [document_item(d) for d in ordered[offset:offset + limit]]
        else:
            statement = select(KnowledgeUnitRow.id).join(DocumentRow).where(DocumentRow.source_id == source_id)
            if resource == "units":
                statement = statement.where(KnowledgeUnitRow.document_id == identifier)
            else:
                statement = statement.where((KnowledgeUnitRow.lineage_id == lineage) | ((KnowledgeUnitRow.lineage_id.is_(None)) & (KnowledgeUnitRow.id == lineage)))
            total = session.scalar(select(func.count()).select_from(statement.subquery()))
            expected = session.scalars(statement.order_by(DocumentRow.ingested_at, DocumentRow.id, KnowledgeUnitRow.ordinal).limit(limit).offset(offset)).all()
            if total != upstream.total or expected != [u.id for u in upstream.items]:
                raise LibraryError("history_changed", 409)
            items = []
            for dto in upstream.items:
                unit = units.get(dto.id)
                if unit is None or dto.source_id != source_id or unit.document_id != dto.document_id or unit.lineage_id != dto.lineage_id:
                    raise LibraryError("history_integrity_failed", 409)
                if session.scalar(select(func.count()).select_from(RevisionRow).where(RevisionRow.entity_id == unit.lineage_id)) > MAX_HISTORY_ROWS:
                    raise LibraryError("history_too_large", 413)
                chain = revisions.list_for(RevisionEntityType.KNOWLEDGE_UNIT, unit.lineage_id)
                mark = stale_mark_at(chain)
                status = resolve_status(unit, head=head, head_lineages=head_lineages,
                    published=first_published_at(timeline, unit.document_id) is not None, stale=mark is not None)
                items.append({**document_item(by_id[unit.document_id]), "unitId": str(unit.id), "lineageId": str(unit.lineage_id),
                    "ordinal": unit.ordinal, "heading": (unit.heading or "无标题段落")[:512],
                    "contentHash": hashlib.sha256(unit.text.encode("utf-8")).hexdigest(), "status": status.value if status else None})
        result = {"schemaVersion": 1, "resource": resource, "documentId": str(identifier), "checksum": checksum,
            "sourceId": str(source_id), "lineageId": str(lineage) if lineage else None,
            "headDocumentId": str(head.document_id) if head else None, "relation": relation(identifier),
            "headPublishedAt": head.published_at.isoformat() if head else None, "headReverted": head.reverted if head else False,
            "items": items, "total": total, "limit": limit, "offset": offset}
    result["library"] = store.page("sources", 1, 0)["library"]
    store.check_identity()
    if len(json.dumps(result, ensure_ascii=False).encode()) > MAX_HISTORY_BYTES:
        raise LibraryError("history_too_large", 413)
    return result

def add_history_routes(app, store: LibraryStore, library, api_key: str):
    manager = ManagementService(library)
    bearer = HTTPBearer(auto_error=False)
    def authorize(credentials=Depends(bearer)):
        if credentials is None or not secrets.compare_digest(credentials.credentials, api_key):
            raise HTTPException(401, detail="history_unauthorized")
    @app.get("/v1/workbench/history/{document_id}", dependencies=[Depends(authorize)])
    def history(document_id: str, request: Request):
        try:
            pairs = list(request.query_params.multi_items()); values = dict(pairs)
            resource = values.get("resource")
            required = {"checksum", "library_id", "resource", "limit", "offset"} | ({"lineage_id"} if resource == "lineage" else set())
            if (not re.fullmatch(UUID_PATTERN, document_id) or len(pairs) != len(values) or set(values) != required
                    or resource not in {"versions", "units", "lineage"}
                    or any(not re.fullmatch(r"[0-9a-f]{64}", values[k]) for k in ("checksum", "library_id"))
                    or any(not re.fullmatch(r"0|[1-9][0-9]{0,5}", values[k]) for k in ("limit", "offset"))
                    or not 1 <= int(values["limit"]) <= 100 or int(values["offset"]) > 100000
                    or (resource == "lineage" and not re.fullmatch(UUID_PATTERN, values["lineage_id"]))
                    or request.headers.get("transfer-encoding") or request.headers.get("content-length", "0") != "0"):
                raise LibraryError("history_invalid_reference", 400)
            if values["library_id"] != store.library_id:
                raise LibraryError("history_library_changed", 409)
            return JSONResponse(read_history(store, manager, UUID(document_id), values["checksum"], resource,
                int(values["limit"]), int(values["offset"]), UUID(values["lineage_id"]) if resource == "lineage" else None), headers={"Cache-Control": "no-store"})
        except ManagementReadError as error:
            return JSONResponse({"error": "history_unavailable"}, status_code=error.status, headers={"Cache-Control": "no-store"})
        except LibraryError as error:
            return JSONResponse({"error": error.code}, status_code=error.status, headers={"Cache-Control": "no-store"})
        except Exception:
            return JSONResponse({"error": "history_read_failed"}, status_code=503, headers={"Cache-Control": "no-store"})
