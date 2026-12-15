"""统一会话 API：本机同源、独立写凭据、资料库绑定与有界 JSON。"""
import asyncio
import json
import secrets
import sqlite3
from fastapi import Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.security import HTTPBearer
from starlette.concurrency import run_in_threadpool
from chat_contract import MAX_CHAT_BYTES, bounded
from chat_formats import markdown
from library_store import LibraryError


def add_chat_routes(app, chats, read_key, write_key=None, origin=None):
    bearer = HTTPBearer(auto_error=False)
    prefix = '/v1/workbench/chat'

    def authorize(request: Request, credentials=Depends(bearer)):
        post = request.method == 'POST'
        if post and (not chats.enabled or not write_key or write_key == read_key or not origin): raise HTTPException(403, 'chat_disabled')
        expected = write_key if post else read_key
        if credentials is None or not secrets.compare_digest(credentials.credentials, expected): raise HTTPException(401, 'chat_unauthorized')
        names = [k.lower() for k, _ in request.headers.raw]
        if len(names) != len(set(names)): raise HTTPException(400, 'chat_headers_invalid')
        params = list(request.query_params.multi_items())
        allowed = {'offset'} if request.url.path == prefix + '/sessions' and not post else set()
        if len(params) != len(set(k for k, _ in params)) or set(k for k, _ in params) - allowed: raise HTTPException(400, 'chat_query_invalid')
        if post:
            if request.headers.get('origin') != origin or request.headers.get('x-knowledge-intent') != 'chat-write': raise HTTPException(403, 'chat_origin_invalid')
            if request.headers.get('x-knowledge-library') != chats.library_id: raise HTTPException(409, 'chat_library_changed')
            if request.headers.get('content-type') != 'application/json': raise HTTPException(415, 'chat_format_invalid')
        elif request.headers.get('transfer-encoding') or request.headers.get('content-length', '0') != '0': raise HTTPException(400, 'chat_body_invalid')

    def response(fn, *args):
        try:
            value = fn(*args); bounded(value)
            return JSONResponse(value, headers={'Cache-Control': 'no-store'})
        except LibraryError as exc:
            return JSONResponse({'error': exc.code}, status_code=exc.status, headers={'Cache-Control': 'no-store'})
        except (sqlite3.Error, OSError):
            return JSONResponse({'error': 'chat_storage_unavailable'}, status_code=503, headers={'Cache-Control': 'no-store'})
        except (ValueError, TypeError, RecursionError):
            return JSONResponse({'error': 'chat_invalid'}, status_code=400, headers={'Cache-Control': 'no-store'})

    async def write(request, fn, *args):
        try:
            declared = request.headers.get('content-length')
            if declared is not None and (not declared.isascii() or not declared.isdigit() or int(declared) > MAX_CHAT_BYTES): raise LibraryError('chat_too_large', 413)
            data = bytearray()
            async def receive():
                async for chunk in request.stream():
                    data.extend(chunk)
                    if len(data) > MAX_CHAT_BYTES: raise LibraryError('chat_too_large', 413)
            await asyncio.wait_for(receive(), 15)
            def unique(pairs):
                value = {}
                for k, v in pairs:
                    if k in value: raise ValueError()
                    value[k] = v
                return value
            value = json.loads(data.decode('utf-8'), object_pairs_hook=unique, parse_constant=lambda _: (_ for _ in ()).throw(ValueError()))
            return await run_in_threadpool(response, fn, *args, value)
        except LibraryError as exc:
            return JSONResponse({'error': exc.code}, status_code=exc.status, headers={'Cache-Control': 'no-store'})
        except (ValueError, UnicodeError, RecursionError):
            return JSONResponse({'error': 'chat_invalid'}, status_code=400, headers={'Cache-Control': 'no-store'})
        except asyncio.TimeoutError:
            return JSONResponse({'error': 'chat_timeout'}, status_code=408, headers={'Cache-Control': 'no-store'})

    @app.get(prefix + '/capabilities', dependencies=[Depends(authorize)])
    def capabilities(): return response(chats.capability)

    @app.post(prefix + '/models', dependencies=[Depends(authorize)])
    async def configure(request: Request): return await write(request, chats.configure)

    @app.get(prefix + '/sessions', dependencies=[Depends(authorize)])
    def page(request: Request):
        raw = request.query_params.get('offset', '0')
        if not raw.isascii() or not raw.isdigit() or len(raw) > 6 or str(int(raw)) != raw: raise HTTPException(400, 'chat_query_invalid')
        return response(chats.page, int(raw))

    @app.post(prefix + '/sessions', dependencies=[Depends(authorize)])
    async def create(request: Request): return await write(request, chats.create)

    @app.post(prefix + '/import', dependencies=[Depends(authorize)])
    async def import_archive(request: Request): return await write(request, chats.import_archive)

    @app.get(prefix + '/sessions/{sid}', dependencies=[Depends(authorize)])
    def detail(sid: str): return response(chats.get, sid)

    @app.post(prefix + '/sessions/{sid}', dependencies=[Depends(authorize)])
    async def select(sid: str, request: Request): return await write(request, chats.select_branch, sid)

    @app.post(prefix + '/sessions/{sid}/send', dependencies=[Depends(authorize)])
    async def send(sid: str, request: Request): return await write(request, chats.send, sid)

    @app.get(prefix + '/sessions/{sid}/export', dependencies=[Depends(authorize)])
    def export(sid: str):
        def archive():
            session = chats.get(sid)
            return dict(schemaVersion=1, format='knowledge-chat-export', session=session, markdown=markdown(session))
        return response(archive)
