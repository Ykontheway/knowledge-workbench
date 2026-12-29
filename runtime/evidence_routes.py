"""D7 完整段落证据：使用上游历史证据核验，固定库、文档和 checksum。"""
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
from knowledge.api.management_service import ManagementReadError, ManagementService
from library_store import LibraryError, LibraryStore, display_locator

MAX_EVIDENCE_BYTES = 2 * 1024 * 1024
UUID_PATTERN = r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}"


def evidence_reference(unit_id, values):
    if (not re.fullmatch(UUID_PATTERN, unit_id) or set(values) != {"document_id", "checksum", "library_id"}
            or not re.fullmatch(UUID_PATTERN, values["document_id"])
            or not re.fullmatch(r"[0-9a-f]{64}", values["checksum"])
            or not re.fullmatch(r"[0-9a-f]{64}", values["library_id"])):
        raise LibraryError("evidence_invalid_reference", 400)
    return UUID(unit_id), UUID(values["document_id"])


def read_evidence(store: LibraryStore, manager: ManagementService, unit_id: UUID, document_id: UUID, checksum: str):
    store.check_identity()
    # 不读取 latest，不依据原始文件当前内容重建旧证据。
    evidence = manager.evidence(unit_id)
    if evidence.document_id != document_id or evidence.document_checksum != checksum:
        raise LibraryError("evidence_version_mismatch", 409)
    if (len(evidence.text) != evidence.end_char - evidence.start_char
            or hashlib.sha256(evidence.text.encode("utf-8")).hexdigest() != evidence.content_hash):
        raise LibraryError("evidence_integrity_failed", 409)
    with closing(store.connect()) as connection:
        connection.execute("BEGIN")
        row = connection.execute("""
            SELECT u.text,u.start_char,u.end_char,u.section_path,u.status,
                   d.id,d.source_id,d.checksum,d.locator,d.content_type,d.ingested_at,s.title
            FROM knowledge_units u JOIN documents d ON d.id=u.document_id
            JOIN sources s ON s.id=d.source_id WHERE u.id=?
        """, (unit_id.hex,)).fetchone()
        if row is None:
            raise LibraryError("evidence_unavailable", 410)
        if (row["id"] != document_id.hex or row["source_id"] != evidence.source_id.hex
                or row["checksum"] != checksum or row["text"] != evidence.text
                or (row["start_char"], row["end_char"]) != (evidence.start_char, evidence.end_char)):
            raise LibraryError("evidence_version_mismatch", 409)
        sections = json.loads(row["section_path"])
        if not isinstance(sections, list) or any(not isinstance(part, str) for part in sections):
            raise LibraryError("evidence_integrity_failed", 409)
        document = {"id": str(document_id), "sourceId": str(evidence.source_id),
                    "sourceTitle": (row["title"] or "未命名来源")[:512], "locator": display_locator(row["locator"]),
                    "contentType": row["content_type"], "checksum": row["checksum"], "ingestedAt": row["ingested_at"]}
        status = row["status"]
    if status not in {"active", "stale", "superseded", "deleted"}:
        raise LibraryError("evidence_integrity_failed", 409)
    identity = store.page("sources", 1, 0)["library"]
    result = {"schemaVersion": 1, "library": identity, "document": document,
              "sectionPath": [part[:512] for part in sections[:32]], "unitStatus": status,
              "evidence": evidence.model_dump(mode="json")}
    store.check_identity()
    if len(json.dumps(result, ensure_ascii=False).encode("utf-8")) > MAX_EVIDENCE_BYTES:
        raise LibraryError("evidence_too_large", 413)
    return result


def add_evidence_routes(app, store: LibraryStore, library, api_key: str):
    manager = ManagementService(library)
    bearer = HTTPBearer(auto_error=False)

    def authorize(credentials=Depends(bearer)):
        if credentials is None or not secrets.compare_digest(credentials.credentials, api_key):
            raise HTTPException(401, detail="evidence_unauthorized")

    @app.get("/v1/workbench/evidence/{unit_id}", dependencies=[Depends(authorize)])
    def evidence(unit_id: str, request: Request):
        try:
            pairs = list(request.query_params.multi_items())
            if len(pairs) != 3 or len(dict(pairs)) != 3 or request.headers.get("transfer-encoding") or request.headers.get("content-length", "0") != "0":
                raise LibraryError("evidence_invalid_reference", 400)
            values = dict(pairs)
            unit, document = evidence_reference(unit_id, values)
            if values["library_id"] != store.library_id:
                raise LibraryError("evidence_library_changed", 409)
            return JSONResponse(read_evidence(store, manager, unit, document, values["checksum"]), headers={"Cache-Control": "no-store"})
        except ManagementReadError as error:
            return JSONResponse({"error": "evidence_integrity_failed" if error.status == 409 else "evidence_unavailable"}, status_code=error.status, headers={"Cache-Control": "no-store"})
        except LibraryError as error:
            return JSONResponse({"error": error.code}, status_code=error.status, headers={"Cache-Control": "no-store"})
        except Exception:
            return JSONResponse({"error": "evidence_unavailable"}, status_code=503, headers={"Cache-Control": "no-store"})
