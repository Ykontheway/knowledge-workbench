"""D11 字符预算上下文：复用发行包 build_context，保留完整返回及固定证据。"""
from __future__ import annotations

import json
import secrets
from fastapi import Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.security import HTTPBearer
from knowledge.context import ContextPacket
from knowledge.retrieval import RetrievalMode
from knowledge.api.management_service import ManagementService
from library_store import LibraryError, LibraryStore
from evidence_routes import read_evidence
from search_routes import validate_query

MAX_CONTEXT_BYTES = 256 * 1024


def context_parameters(data):
    if not isinstance(data, dict) or set(data) != {"query", "maxChars", "maxUnits"}:
        raise LibraryError("context_invalid_request", 400)
    query = validate_query(data["query"])
    if type(data["maxChars"]) is not int or not 0 <= data["maxChars"] <= 16000:
        raise LibraryError("context_invalid_parameters", 400)
    if type(data["maxUnits"]) is not int or not 1 <= data["maxUnits"] <= 5:
        raise LibraryError("context_invalid_parameters", 400)
    return {"query": query, "maxChars": data["maxChars"], "maxUnits": data["maxUnits"]}


def build_context(store: LibraryStore, library, parameters, *, at=None):
    parameters = context_parameters(parameters)
    store.check_identity()
    packet = ContextPacket.model_validate(library.build_context(
        parameters["query"], mode=RetrievalMode.LEXICAL, top_k=5, include_stale=False,
        max_chars=parameters["maxChars"], max_units=parameters["maxUnits"], at=at).model_dump())
    if (packet.mode != RetrievalMode.LEXICAL or packet.include_stale or packet.missing_vector_ids
            or packet.query != parameters["query"] or packet.max_chars != parameters["maxChars"]
            or packet.max_units != parameters["maxUnits"] or len(packet.blocks) + len(packet.skipped) > 5):
        raise LibraryError("context_invalid_result")
    anchors = []
    manager = ManagementService(library)
    for block in packet.blocks:
        citation = block.citation
        evidence = read_evidence(store, manager, citation.knowledge_unit_id, citation.document_id, block.document_checksum)
        if (evidence["evidence"]["text"] != citation.quote or evidence["evidence"]["lineage_id"] != str(block.lineage_id)
                or evidence["evidence"]["source_id"] != str(citation.source_id)):
            raise LibraryError("context_integrity_failed", 409)
        anchors.append({"unitId": str(citation.knowledge_unit_id), "contentHash": evidence["evidence"]["content_hash"],
                        "sourceTitle": evidence["document"]["sourceTitle"]})
    result = {"schemaVersion": 1, "library": store.page("sources", 1, 0)["library"],
              "parameters": parameters, "topK": 5, "scope": "active", "packet": packet.model_dump(mode="json"), "anchors": anchors}
    store.check_identity()
    if len(json.dumps(result, ensure_ascii=False).encode("utf-8")) > MAX_CONTEXT_BYTES:
        raise LibraryError("context_too_large", 413)
    return result


def add_context_routes(app, store, library, api_key, origin=None):
    bearer = HTTPBearer(auto_error=False)

    def authorize(request: Request, credentials=Depends(bearer)):
        if credentials is None or not secrets.compare_digest(credentials.credentials, api_key):
            raise HTTPException(401, detail="context_unauthorized")
        if origin and request.headers.get("origin") != origin:
            raise HTTPException(403, detail="context_forbidden")
        if request.query_params or request.headers.get("x-knowledge-intent") != "knowledge-context":
            raise HTTPException(400, detail="context_invalid_request")
        if request.headers.get("x-knowledge-library") != store.library_id:
            raise HTTPException(409, detail="context_library_changed")

    @app.post("/v1/workbench/context", dependencies=[Depends(authorize)])
    async def context(request: Request):
        try:
            if request.headers.get("content-type") != "application/json":
                raise LibraryError("context_invalid_request", 400)
            body = bytearray()
            async for chunk in request.stream():
                body.extend(chunk)
                if len(body) > 8192:
                    raise LibraryError("context_too_large", 413)
            def unique(pairs):
                data = dict(pairs)
                if len(data) != len(pairs):
                    raise ValueError()
                return data
            parameters = context_parameters(json.loads(body.decode("utf-8"), object_pairs_hook=unique))
            from starlette.concurrency import run_in_threadpool
            return JSONResponse(await run_in_threadpool(build_context, store, library, parameters), headers={"Cache-Control": "no-store"})
        except LibraryError as error:
            return JSONResponse({"error": error.code}, status_code=error.status, headers={"Cache-Control": "no-store"})
        except (ValueError, UnicodeError):
            return JSONResponse({"error": "context_invalid_request"}, status_code=400, headers={"Cache-Control": "no-store"})
        except Exception:
            return JSONResponse({"error": "context_unavailable"}, status_code=503, headers={"Cache-Control": "no-store"})
