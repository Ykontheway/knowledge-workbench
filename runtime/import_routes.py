"""经过独立写凭据与同源校验的有界单文件上传。"""
from __future__ import annotations

import secrets
import asyncio
import re

from fastapi import Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.security import HTTPBearer
from starlette.concurrency import run_in_threadpool

from import_service import EXTENSIONS, MAX_BYTES, ImportService, validate_filename
from library_store import LibraryError, LibraryStore


def add_import_routes(app, store: LibraryStore, read_key: str, service: ImportService | None = None,
                      write_key: str | None = None, origin: str | None = None):
    bearer = HTTPBearer(auto_error=False)
    def read_auth(credentials=Depends(bearer)):
        if credentials is None or not secrets.compare_digest(credentials.credentials, read_key):
            raise HTTPException(401, detail="import_unauthorized")

    def write_auth(request: Request, credentials=Depends(bearer)):
        if service is None or not write_key or write_key == read_key or not origin:
            raise HTTPException(403, detail="import_disabled")
        if credentials is None or not secrets.compare_digest(credentials.credentials, write_key):
            raise HTTPException(401, detail="import_unauthorized")
        if request.headers.get("origin") != origin or request.headers.get("x-knowledge-intent") != "single-file-import":
            raise HTTPException(403, detail="import_origin_invalid")
        for name in ("authorization", "origin", "x-knowledge-intent", "x-knowledge-library", "content-type", "content-length"):
            if len(request.headers.getlist(name)) > 1:
                raise HTTPException(400, detail="import_headers_invalid")

    def error(value: LibraryError):
        return JSONResponse({"error": value.code}, status_code=value.status, headers={"Cache-Control": "no-store"})

    @app.get("/v1/workbench/imports/capabilities", dependencies=[Depends(read_auth)])
    def capabilities(request: Request):
        if request.query_params:
            return error(LibraryError("import_query_invalid", 400))
        try:
            info = store.page("sources", 1, 0)["library"]
            return JSONResponse({"schemaVersion": 1, "enabled": service is not None,
                                 "maxBytes": MAX_BYTES, "extensions": list(EXTENSIONS), "library": info},
                                headers={"Cache-Control": "no-store"})
        except LibraryError as exc:
            return error(exc)

    @app.post("/v1/workbench/imports", dependencies=[Depends(write_auth)])
    async def upload(request: Request):
        try:
            params = list(request.query_params.multi_items())
            if len(params) != 1 or params[0][0] != "filename":
                raise LibraryError("import_query_invalid", 400)
            filename = validate_filename(params[0][1])
            if request.headers.get("x-knowledge-library") != store.library_id:
                raise LibraryError("import_library_mismatch", 409)
            if request.headers.get("content-type") != "application/octet-stream":
                raise LibraryError("import_content_type_invalid", 415)
            length = request.headers.get("content-length")
            if length is not None and (not re.fullmatch(r"[0-9]{1,10}", length) or int(length) > MAX_BYTES):
                raise LibraryError("import_too_large", 413)
            body = bytearray()
            async with asyncio.timeout(15):
                async for chunk in request.stream():
                    if len(body) + len(chunk) > MAX_BYTES:
                        raise LibraryError("import_too_large", 413)
                    body.extend(chunk)
            if length is not None and len(body) != int(length):
                raise LibraryError("import_size_mismatch", 400)
            result = await run_in_threadpool(service.import_file, filename, bytes(body))
            return JSONResponse(result, headers={"Cache-Control": "no-store"})
        except LibraryError as exc:
            return error(exc)
        except TimeoutError:
            return error(LibraryError("import_upload_timeout", 408))
