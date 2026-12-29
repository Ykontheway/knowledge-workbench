"""D6 固定 lexical/active 检索，绑定启动时的资料库，仅投影有限证据摘录。"""
from __future__ import annotations

import secrets
from fastapi import Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.security import HTTPBearer
from knowledge.retrieval import RetrievalMode
from library_store import LibraryStore, LibraryError, display_locator

MAX_QUERY_CHARS = 2000
MAX_REQUEST_BYTES = 8192
TOP_K = 5
EXCERPT_CHARS = 1200


def validate_query(value):
    if not isinstance(value, str) or not value.strip() or len(value) > MAX_QUERY_CHARS or any(ord(c) < 32 for c in value):
        raise LibraryError("search_invalid_query", 400)
    return value.strip()


def search_library(store: LibraryStore, library, query: str, *, at=None):
    query = validate_query(query)
    store.check_identity()
    result = library.search(query, mode=RetrievalMode.LEXICAL, top_k=TOP_K, include_stale=False, at=at)
    if result.mode != RetrievalMode.LEXICAL or result.include_stale or any(hit.status.value != "active" for hit in result.hits):
        raise LibraryError("search_invalid_result")
    hits = [{"unitId": str(hit.unit.id), "documentId": str(hit.document.id), "sourceId": str(hit.source.id),
             "sourceTitle": (hit.source.title or "未命名来源")[:512], "locator": display_locator(hit.document.locator),
             "checksum": hit.document.checksum, "sectionPath": [part[:512] for part in hit.unit.section_path[:32]],
             "excerpt": hit.unit.text[:EXCERPT_CHARS], "truncated": len(hit.unit.text) > EXCERPT_CHARS,
             "startChar": hit.unit.start_char, "endChar": hit.unit.end_char, "status": "active", "score": hit.score}
            for hit in result.hits]
    identity = store.page("sources", 1, 0)["library"]
    store.check_identity()
    return {"schemaVersion": 1, "mode": "lexical", "scope": "active", "query": query,
            "library": identity, "evaluatedAt": result.evaluated_at.isoformat(), "topK": TOP_K, "hits": hits}


def add_search_routes(app, store: LibraryStore, library, api_key: str, origin: str | None = None):
    bearer = HTTPBearer(auto_error=False)

    def authorize(request: Request, credentials=Depends(bearer)):
        if credentials is None or not secrets.compare_digest(credentials.credentials, api_key):
            raise HTTPException(401, detail="search_unauthorized")
        if origin and request.headers.get("origin") != origin:
            raise HTTPException(403, detail="search_forbidden")
        if request.query_params or request.headers.get("x-knowledge-intent") != "knowledge-search":
            raise HTTPException(400, detail="search_invalid_request")
        if request.headers.get("x-knowledge-library") != store.library_id:
            raise HTTPException(409, detail="search_library_changed")

    @app.post("/v1/workbench/search", dependencies=[Depends(authorize)])
    async def search(request: Request):
        try:
            if request.headers.get("content-type") != "application/json":
                raise LibraryError("search_invalid_request", 400)
            body = bytearray()
            async for chunk in request.stream():
                body.extend(chunk)
                if len(body) > MAX_REQUEST_BYTES:
                    raise LibraryError("search_too_large", 413)
            import json
            def unique(pairs):
                data = dict(pairs)
                if len(data) != len(pairs):
                    raise ValueError()
                return data
            data = json.loads(body.decode("utf-8"), object_pairs_hook=unique)
            if not isinstance(data, dict) or set(data) != {"query"}:
                raise LibraryError("search_invalid_request", 400)
            query = validate_query(data["query"])
            # 同步检索在工作线程执行，服务事件循环仍能处理其他只读请求。
            from starlette.concurrency import run_in_threadpool
            result = await run_in_threadpool(search_library, store, library, query)
            if len(json.dumps(result, ensure_ascii=False).encode("utf-8")) > 64 * 1024:
                raise LibraryError("search_response_too_large")
            return JSONResponse(result, headers={"Cache-Control": "no-store"})
        except LibraryError as error:
            return JSONResponse({"error": error.code}, status_code=error.status, headers={"Cache-Control": "no-store"})
        except (ValueError, UnicodeError):
            return JSONResponse({"error": "search_invalid_query"}, status_code=400, headers={"Cache-Control": "no-store"})
        except Exception:
            return JSONResponse({"error": "search_unavailable"}, status_code=503, headers={"Cache-Control": "no-store"})
