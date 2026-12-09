"""D8 固定文档详情：只读投影上游元数据，以保存的段落还原并校验全文。"""
from __future__ import annotations
import hashlib
import json
import re
import secrets
from contextlib import closing
from uuid import UUID
from fastapi import Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.security import HTTPBearer
from knowledge.api.management_service import ManagementService, ManagementReadError
from knowledge.api.management_models import PageQuery
from library_store import LibraryStore, LibraryError, display_locator

MAX_DOCUMENT_BYTES = 2 * 1024 * 1024
MAX_UNITS = 10000
UUID_PATTERN = r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}"

def read_document(store: LibraryStore, manager: ManagementService, identifier: UUID, checksum: str):
    store.check_identity()
    dto = manager.document(identifier, PageQuery(limit=1, offset=0))
    if dto.checksum != checksum:
        raise LibraryError("document_version_mismatch", 409)
    with closing(store.connect()) as connection:
        connection.execute("BEGIN")
        row = connection.execute("""SELECT d.id,d.source_id,d.locator,d.content_type,d.checksum,d.ingested_at,
            s.kind,s.title,s.uri,s.created_at,
            (SELECT count(*) FROM documents v WHERE v.source_id=d.source_id) AS versions
            FROM documents d JOIN sources s ON s.id=d.source_id WHERE d.id=?""", (identifier.hex,)).fetchone()
        if row is None:
            raise LibraryError("document_unavailable", 404)
        if row["checksum"] != checksum or row["source_id"] != dto.source_id.hex:
            raise LibraryError("document_version_mismatch", 409)
        count = connection.execute("SELECT count(*) FROM knowledge_units WHERE document_id=?", (identifier.hex,)).fetchone()[0]
        if count > MAX_UNITS:
            raise LibraryError("document_too_large", 413)
        units = connection.execute("SELECT ordinal,start_char,end_char,text FROM knowledge_units WHERE document_id=? ORDER BY ordinal", (identifier.hex,)).fetchall()
        position = 0; parts = []; complete = bool(units); size = 0
        for ordinal, unit in enumerate(units):
            text = unit["text"]
            if not isinstance(text, str) or unit["ordinal"] != ordinal or unit["start_char"] != position or unit["end_char"] - unit["start_char"] != len(text):
                complete = False; break
            size += len(text.encode("utf-8"))
            if size > MAX_DOCUMENT_BYTES:
                raise LibraryError("document_too_large", 413)
            parts.append(text); position = unit["end_char"]
        content = "".join(parts)
        ready = complete and hashlib.sha256(content.encode("utf-8")).hexdigest() == checksum
        result = {"schemaVersion": 1,
            "document": {"id": str(identifier), "sourceId": str(dto.source_id), "sourceTitle": (row["title"] or "未命名来源")[:512],
                "locator": display_locator(row["locator"]), "contentType": row["content_type"], "checksum": checksum,
                "ingestedAt": row["ingested_at"], "unitCount": count},
            "source": {"id": str(dto.source_id), "title": (row["title"] or "未命名来源")[:512], "kind": row["kind"],
                "uri": display_locator(row["uri"]), "createdAt": row["created_at"], "versionCount": row["versions"]},
            "content": {"status": "ready" if ready else "unavailable", "text": content if ready else None,
                "charCount": len(content) if ready else None, "reason": None if ready else "saved_content_incomplete"}}
    result["library"] = store.page("sources", 1, 0)["library"]
    store.check_identity()
    if len(json.dumps(result, ensure_ascii=False).encode("utf-8")) > MAX_DOCUMENT_BYTES:
        raise LibraryError("document_too_large", 413)
    return result

def add_document_routes(app, store: LibraryStore, library, api_key: str):
    manager = ManagementService(library); bearer = HTTPBearer(auto_error=False)
    def authorize(credentials=Depends(bearer)):
        if credentials is None or not secrets.compare_digest(credentials.credentials, api_key):
            raise HTTPException(401, detail="document_unauthorized")
    @app.get("/v1/workbench/documents/{document_id}", dependencies=[Depends(authorize)])
    def document(document_id: str, request: Request):
        try:
            pairs = list(request.query_params.multi_items()); values = dict(pairs)
            if (not re.fullmatch(UUID_PATTERN, document_id) or len(pairs) != 2 or set(values) != {"checksum", "library_id"}
                    or any(not re.fullmatch(r"[0-9a-f]{64}", value) for value in values.values())
                    or request.headers.get("transfer-encoding") or request.headers.get("content-length", "0") != "0"):
                raise LibraryError("document_invalid_reference", 400)
            if values["library_id"] != store.library_id:
                raise LibraryError("document_library_changed", 409)
            return JSONResponse(read_document(store, manager, UUID(document_id), values["checksum"]), headers={"Cache-Control": "no-store"})
        except ManagementReadError as error:
            return JSONResponse({"error": "document_unavailable"}, status_code=error.status, headers={"Cache-Control": "no-store"})
        except LibraryError as error:
            return JSONResponse({"error": error.code}, status_code=error.status, headers={"Cache-Control": "no-store"})
        except Exception:
            return JSONResponse({"error": "document_read_failed"}, status_code=503, headers={"Cache-Control": "no-store"})
