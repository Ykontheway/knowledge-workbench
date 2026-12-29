"""沿用 Knowledge API，增加经过认证的工作台来源／文档只读列表。"""

from __future__ import annotations

import os
import re
import secrets
from pathlib import Path
from urllib.parse import quote

from fastapi import Depends, HTTPException, Query, Request
from fastapi.responses import JSONResponse
from fastapi.security import HTTPBearer
from knowledge.api.app import create_app
from knowledge.application import KnowledgeLibrary
from knowledge.storage import create_session_factory, create_sqlite_engine
from sqlalchemy import event
from sqlalchemy.engine import URL

from library_store import LibraryError, LibraryStore
from import_routes import add_import_routes
from import_service import ImportService
from import_jobs import ImportJobs
from import_job_routes import add_import_job_routes
from search_routes import add_search_routes
from context_routes import add_context_routes
from evidence_routes import add_evidence_routes
from document_routes import add_document_routes
from history_routes import add_history_routes
from diff_routes import add_diff_routes
from task_store import TaskStore
from task_routes import add_task_routes
from tool_routes import add_tool_routes
from chat_store import ChatStore
from chat_routes import add_chat_routes


def add_library_routes(app, store: LibraryStore, api_key: str) -> None:
    bearer = HTTPBearer(auto_error=False)

    def authorize(request: Request, credentials=Depends(bearer)) -> None:
        if credentials is None or not secrets.compare_digest(credentials.credentials, api_key):
            raise HTTPException(401, detail="library_unauthorized")
        allowed = {"limit", "offset"}
        if request.url.path.endswith("/documents"):
            allowed.add("source_id")
        keys = [key for key, _ in request.query_params.multi_items()]
        if set(keys) - allowed or len(keys) != len(set(keys)):
            raise HTTPException(400, detail="library_invalid_query")

    def page(resource: str, limit: int, offset: int, source_id: str | None = None):
        try:
            data = store.page(resource, limit, offset, source_id)
            return JSONResponse(data, headers={"Cache-Control": "no-store"})
        except LibraryError as error:
            return JSONResponse({"error": error.code}, status_code=error.status, headers={"Cache-Control": "no-store"})

    @app.get("/v1/workbench/library/sources", dependencies=[Depends(authorize)])
    def sources(limit: int = Query(20, ge=1, le=100), offset: int = Query(0, ge=0, le=100_000)):
        return page("sources", limit, offset)

    @app.get("/v1/workbench/library/documents", dependencies=[Depends(authorize)])
    def documents(limit: int = Query(20, ge=1, le=100), offset: int = Query(0, ge=0, le=100_000), source_id: str | None = None):
        return page("documents", limit, offset, source_id)


def run_workbench_server(database: Path, port: int) -> None:
    import uvicorn

    api_key = os.environ.get("KNOWLEDGE_API_KEY")
    if not api_key or not api_key.strip() or not 1 <= port <= 65535:
        raise ValueError("workbench_configuration_invalid")
    store = LibraryStore(database)
    url = URL.create("sqlite+pysqlite", database=f"file:{quote(store.path.as_posix(), safe='/')}", query={"mode": "ro", "uri": "true"})
    engine = create_sqlite_engine(url.render_as_string(hide_password=False))
    engine.url = engine.url.set(database=store.path.as_posix())

    @event.listens_for(engine, "connect")
    def readonly(connection, _record):
        connection.execute("PRAGMA query_only=ON")

    write_engine = None
    jobs = None
    try:
        # 只打开已准备的 0.1.0 库；不建表、不迁移、不回填 FTS。
        library = KnowledgeLibrary(create_session_factory(engine))
        app = create_app(library, api_key=api_key, enable_management=True)
        add_library_routes(app, store, api_key)
        add_search_routes(app, store, library, api_key, os.environ.get("KNOWLEDGE_WORKBENCH_ORIGIN"))
        add_context_routes(app, store, library, api_key, os.environ.get("KNOWLEDGE_WORKBENCH_ORIGIN"))
        add_evidence_routes(app, store, library, api_key)
        add_document_routes(app, store, library, api_key)
        add_history_routes(app, store, library, api_key)
        add_diff_routes(app, store, library, api_key)
        service = None
        write_key = os.environ.get("KNOWLEDGE_IMPORT_KEY")
        origin = os.environ.get("KNOWLEDGE_WORKBENCH_ORIGIN")
        if os.environ.get("KNOWLEDGE_IMPORT_ENABLED") == "1":
            match = re.fullmatch(r"http://127\.0\.0\.1:([1-9][0-9]{0,4})", origin or "")
            if not write_key or write_key == api_key or not re.fullmatch(r"[!-~]{1,1024}", write_key) or not match or int(match[1]) > 65535:
                raise ValueError("import_configuration_invalid")
            write_url = url.set(query={"mode": "rw", "uri": "true"})
            write_engine = create_sqlite_engine(write_url.render_as_string(hide_password=False))
            write_engine.url = write_engine.url.set(database=store.path.as_posix())
            service = ImportService(store, write_engine)
        add_import_routes(app, store, api_key, service, write_key, origin)
        jobs = ImportJobs(store, service)
        add_import_job_routes(app, jobs, api_key, write_key, origin)
        tasks = TaskStore(jobs)
        add_task_routes(app, tasks, api_key, write_key, origin)
        add_tool_routes(app, tasks, api_key, origin)
        add_chat_routes(app, ChatStore(tasks), api_key, write_key, origin)
        uvicorn.run(app, host="127.0.0.1", port=port, access_log=False)
    finally:
        if jobs is not None:
            jobs.close()
        if write_engine is not None:
            write_engine.dispose()
        engine.dispose()
