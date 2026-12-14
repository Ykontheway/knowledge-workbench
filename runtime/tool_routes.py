"""D15—D17 配置与只读诊断，浏览器不能提交待执行的命令或路径。"""
import asyncio
import json
import secrets
import shutil
from fastapi import Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.security import HTTPBearer
from starlette.concurrency import run_in_threadpool
from client_config import client_configs
from library_store import LibraryError
from mcp_probe import McpProbe
from mcp_bridge import handoff_data


def add_tool_routes(app, tasks, read_key, origin):
    bearer = HTTPBearer(auto_error=False)
    probe = McpProbe(tasks)
    def auth(request: Request, credentials=Depends(bearer)):
        if credentials is None or not secrets.compare_digest(credentials.credentials, read_key):
            raise HTTPException(401, detail='tool_unauthorized')
        names = [key for key,_ in request.headers.raw]
        if len(names) != len(set(names)) or request.query_params:
            raise HTTPException(400, detail='tool_invalid_request')
        if request.method == 'POST':
            if request.headers.get('origin') != origin or request.headers.get('x-knowledge-intent') != 'mcp-diagnose':
                raise HTTPException(403, detail='tool_invalid_origin')
            if request.headers.get('x-knowledge-library') != tasks.store.library_id:
                raise HTTPException(409, detail='tool_library_changed')
            if request.headers.get('content-type') != 'application/json':
                raise HTTPException(415, detail='tool_invalid_format')
        elif request.headers.get('content-length','0') != '0' or request.headers.get('transfer-encoding'):
            raise HTTPException(400, detail='tool_invalid_request')
    def result(fn, *args):
        try: return JSONResponse(fn(*args), headers={'Cache-Control':'no-store'})
        except LibraryError as exc: return JSONResponse({'error':exc.code},status_code=exc.status,headers={'Cache-Control':'no-store'})
    @app.get('/v1/workbench/tools/config', dependencies=[Depends(auth)])
    def config(): return result(client_configs, tasks.store)
    @app.get('/v1/workbench/tools/clients', dependencies=[Depends(auth)])
    def clients():
        def status():
            tasks.store.check_identity()
            return dict(schemaVersion=1, libraryId=tasks.store.library_id, scope='host-executable-check', clientVerified=False,
                        clients=[dict(client='claude-code', installed=shutil.which('claude') is not None),
                                 dict(client='cursor', installed=shutil.which('cursor-agent') is not None or shutil.which('cursor') is not None)])
        return result(status)
    @app.post('/v1/workbench/tools/diagnose', dependencies=[Depends(auth)])
    async def diagnose(request: Request):
        try:
            raw = bytearray()
            async def receive():
                async for chunk in request.stream():
                    raw.extend(chunk)
                    if len(raw) > 4096: raise LibraryError('tool_too_large',413)
            await asyncio.wait_for(receive(),15)
            def unique(pairs):
                result = {}
                for key,value in pairs:
                    if key in result: raise ValueError()
                    result[key] = value
                return result
            body = json.loads(raw.decode('utf-8'),object_pairs_hook=unique)
            if (not isinstance(body,dict) or set(body) not in ({'query'}, {'query','taskId','revision'})
                    or not isinstance(body['query'],str) or not body['query'].strip() or len(body['query'])>256
                    or any(ord(c)<32 for c in body['query'])): raise LibraryError('tool_invalid_request',400)
            if 'taskId' in body: handoff_data(tasks,body['taskId'],body['revision'])
            return await run_in_threadpool(result,probe.run,body['query'],body.get('taskId'),body.get('revision'))
        except LibraryError as exc: return JSONResponse({'error':exc.code},status_code=exc.status,headers={'Cache-Control':'no-store'})
        except (ValueError,UnicodeError): return JSONResponse({'error':'tool_invalid_request'},status_code=400,headers={'Cache-Control':'no-store'})
        except asyncio.TimeoutError: return JSONResponse({'error':'tool_timeout'},status_code=408,headers={'Cache-Control':'no-store'})
