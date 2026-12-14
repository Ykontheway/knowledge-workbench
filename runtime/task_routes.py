"""D13 任务读写：凭据、同源、库绑定及有界正文沿用工作台约束。"""
import asyncio
import json
import secrets
from fastapi import Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.security import HTTPBearer
from starlette.concurrency import run_in_threadpool
from task_store import MAX_TASK_BYTES, TaskStore
from library_store import LibraryError


def add_task_routes(app, tasks: TaskStore, read_key, write_key=None, origin=None):
    bearer = HTTPBearer(auto_error=False)

    def authorize(request: Request, credentials=Depends(bearer)):
        post = request.method == 'POST'
        if post and (not tasks.enabled or not write_key or write_key == read_key or not origin):
            raise HTTPException(403, detail='task_disabled')
        if credentials is None or not secrets.compare_digest(credentials.credentials, write_key if post else read_key):
            raise HTTPException(401, detail='task_unauthorized')
        names = [key.lower() for key, _ in request.headers.raw]
        if len(names) != len(set(names)):
            raise HTTPException(400, detail='task_invalid_headers')
        pairs = request.query_params.multi_items()
        if len(pairs) != len(set(k for k, _ in pairs)):
            raise HTTPException(400, detail='task_invalid_query')
        allowed = {'revision'} if post else ({'offset'} if request.url.path.endswith('/tasks') else set())
        if set(k for k, _ in pairs) - allowed:
            raise HTTPException(400, detail='task_invalid_query')
        if post:
            if request.headers.get('origin') != origin or request.headers.get('x-knowledge-intent') != 'task-save':
                raise HTTPException(403, detail='task_origin_invalid')
            if request.headers.get('x-knowledge-library') != tasks.store.library_id:
                raise HTTPException(409, detail='task_library_changed')
            if request.headers.get('content-type') != 'application/json':
                raise HTTPException(415, detail='task_format_invalid')
        elif request.headers.get('transfer-encoding') or request.headers.get('content-length', '0') != '0':
            raise HTTPException(400, detail='task_body_invalid')

    def number(request, key, maximum, required=False):
        raw = request.query_params.get(key, None if required else '0')
        if raw is None or len(raw) > 7 or not raw.isascii() or not raw.isdigit() or str(int(raw)) != raw or int(raw) > maximum:
            raise LibraryError('task_invalid_query', 400)
        return int(raw)

    def response(fn, *args):
        try:
            return JSONResponse(fn(*args), headers={'Cache-Control': 'no-store'})
        except LibraryError as exc:
            return JSONResponse({'error': exc.code}, status_code=exc.status, headers={'Cache-Control': 'no-store'})

    @app.get('/v1/workbench/tasks/capabilities', dependencies=[Depends(authorize)])
    def capability():
        return response(lambda: dict(schemaVersion=1, libraryId=tasks.store.page('sources', 1, 0)['library']['id'], enabled=tasks.enabled))

    @app.get('/v1/workbench/tasks', dependencies=[Depends(authorize)])
    def page(request: Request):
        return response(lambda: tasks.page(number(request, 'offset', 100000)))

    @app.get('/v1/workbench/tasks/{identifier}', dependencies=[Depends(authorize)])
    def detail(identifier: str):
        return response(tasks.get, identifier)

    async def write(request, identifier, reindex=False):
        try:
            revision = number(request, 'revision', 1000000, True)
            declared = request.headers.get('content-length')
            if declared is not None and (not declared.isascii() or not declared.isdigit() or int(declared) > MAX_TASK_BYTES):
                raise LibraryError('task_too_large', 413)
            data = bytearray()
            async def receive():
                async for chunk in request.stream():
                    data.extend(chunk)
                    if len(data) > MAX_TASK_BYTES:
                        raise LibraryError('task_too_large', 413)
            await asyncio.wait_for(receive(), 15)
            if reindex:
                if data:
                    raise LibraryError('task_body_invalid', 400)
                return await run_in_threadpool(response, tasks.reindex, identifier, revision)
            def unique(pairs):
                value = {}
                for key, item in pairs:
                    if key in value: raise ValueError()
                    value[key] = item
                return value
            value = json.loads(data.decode('utf-8'), object_pairs_hook=unique)
            return await run_in_threadpool(response, tasks.save, identifier, revision, value)
        except LibraryError as exc:
            return JSONResponse({'error': exc.code}, status_code=exc.status, headers={'Cache-Control': 'no-store'})
        except (ValueError, UnicodeError):
            return JSONResponse({'error': 'task_invalid'}, status_code=400, headers={'Cache-Control': 'no-store'})
        except asyncio.TimeoutError:
            return JSONResponse({'error': 'task_timeout'}, status_code=408, headers={'Cache-Control': 'no-store'})

    @app.post('/v1/workbench/tasks/{identifier}', dependencies=[Depends(authorize)])
    async def save(identifier: str, request: Request):
        return await write(request, identifier)

    @app.post('/v1/workbench/tasks/{identifier}/index', dependencies=[Depends(authorize)])
    async def reindex(identifier: str, request: Request):
        return await write(request, identifier, True)
