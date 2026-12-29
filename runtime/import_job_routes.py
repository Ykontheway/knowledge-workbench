"""D5 导入记录 API，复用独立写权限和有界上传。"""
import asyncio
import re
import secrets

from fastapi import Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.security import HTTPBearer
from starlette.concurrency import run_in_threadpool

from import_jobs import ImportJobs, job_id
from import_service import MAX_BYTES
from library_store import LibraryError


def add_import_job_routes(app, jobs: ImportJobs, read_key, write_key=None, origin=None):
    bearer = HTTPBearer(auto_error=False)

    def auth(request: Request, credentials=Depends(bearer)):
        write = request.method == "POST"
        if write and (jobs.importer is None or not write_key or write_key == read_key):
            raise HTTPException(403, detail="import_disabled")
        key = write_key if write else read_key
        if credentials is None or not secrets.compare_digest(credentials.credentials, key):
            raise HTTPException(401, detail="import_unauthorized")
        for name in ("authorization", "origin", "content-type", "content-length", "x-knowledge-intent", "x-knowledge-library", "x-knowledge-request"):
            if len(request.headers.getlist(name)) > 1:
                raise HTTPException(400, detail="import_headers_invalid")
        if write and (request.headers.get("origin") != origin or request.headers.get("x-knowledge-intent") != "single-file-import"):
            raise HTTPException(403, detail="import_origin_invalid")
        if write and request.headers.get("x-knowledge-library") != jobs.store.library_id:
            raise HTTPException(409, detail="import_library_mismatch")

    def failure(exc):
        return JSONResponse({"error": exc.code}, status_code=exc.status, headers={"Cache-Control": "no-store"})

    async def handle(request, action):
        try:
            return JSONResponse(await run_in_threadpool(action), headers={"Cache-Control": "no-store"})
        except LibraryError as exc:
            return failure(exc)
        except Exception:
            return failure(LibraryError("import_jobs_unavailable"))

    @app.get("/v1/workbench/imports/jobs", dependencies=[Depends(auth)])
    async def listing(request: Request):
        if request.query_params:
            return failure(LibraryError("import_query_invalid", 400))
        return await handle(request, jobs.page)

    @app.get("/v1/workbench/imports/jobs/{identifier}", dependencies=[Depends(auth)])
    async def detail(request: Request, identifier: str):
        if request.query_params:
            return failure(LibraryError("import_query_invalid", 400))
        return await handle(request, lambda: jobs.get(identifier))

    @app.post("/v1/workbench/imports/jobs", dependencies=[Depends(auth)])
    async def create(request: Request):
        try:
            pairs = list(request.query_params.multi_items())
            if len(pairs) != 2 or {key for key, _ in pairs} != {"filename", "policy"}:
                raise LibraryError("import_query_invalid", 400)
            identifier = job_id(request.headers.get("x-knowledge-request", ""))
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
            if length is not None and int(length) != len(body):
                raise LibraryError("import_size_mismatch", 400)
            return await handle(request, lambda: jobs.create(identifier, request.query_params["filename"], request.query_params["policy"], bytes(body)))
        except LibraryError as exc:
            return failure(exc)
        except TimeoutError:
            return failure(LibraryError("import_upload_timeout", 408))

    @app.post("/v1/workbench/imports/jobs/{identifier}/retry", dependencies=[Depends(auth)])
    async def retry(request: Request, identifier: str):
        pairs = list(request.query_params.multi_items())
        if len(pairs) != 1 or pairs[0][0] != "attempt" or not re.fullmatch(r"[1-9][0-9]{0,5}", pairs[0][1]):
            return failure(LibraryError("import_query_invalid", 400))
        if request.headers.get("transfer-encoding") or request.headers.get("content-length", "0") != "0":
            return failure(LibraryError("import_query_invalid", 400))
        return await handle(request, lambda: jobs.retry(job_id(identifier), int(pairs[0][1])))
