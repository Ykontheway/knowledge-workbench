"""D15—D17 固定只读 MCP 入口；增加按任务版本读取交接的工具。"""
from __future__ import annotations
import hashlib
import json
import sqlite3
import sys
from contextlib import closing, redirect_stdout
from io import TextIOWrapper
from uuid import UUID
from sqlalchemy import URL, create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import NullPool
from import_jobs import ImportJobs
from library_store import LibraryError, LibraryStore
from task_store import TaskStore
from task_contract import handoff_markdown


def handoff_data(tasks, identifier, revision):
    if not isinstance(identifier, str) or type(revision) is not int or not 1 <= revision <= 1000001:
        raise LibraryError('task_invalid', 400)
    item = tasks.get(identifier)
    if item['revision'] != revision:
        raise LibraryError('task_conflict', 409)
    if item['indexStatus'] != 'indexed' or not item['document']:
        raise LibraryError('task_not_indexed', 409)
    doc = item['document']
    with closing(tasks.store.connect()) as db:
        row = db.execute('SELECT checksum,source_id FROM documents WHERE id=?', (UUID(doc['id']).hex,)).fetchone()
    if row is None or (row['checksum'], str(UUID(row['source_id']))) != (doc['checksum'], doc['sourceId']):
        raise LibraryError('task_document_changed', 409)
    if tasks.get(identifier) != item:
        raise LibraryError('task_conflict', 409)
    text = handoff_markdown(item)
    return dict(schemaVersion=1, taskId=item['id'], taskRevision=item['revision'], libraryId=item['libraryId'],
                document=doc, title=item['title'], state=item['state'], decisions=item['decisions'], handoff=item['handoff'],
                markdown=text, handoffSha256=hashlib.sha256(text.encode()).hexdigest())


def create_workbench_server(service, tasks):
    from mcp import types
    from knowledge.mcp.server import create_server
    server = create_server(service)
    list_original = server.request_handlers[types.ListToolsRequest]
    call_original = server.request_handlers[types.CallToolRequest]
    async def list_tools(request):
        response = await list_original(request)
        response.root.tools.append(types.Tool(name='get_task_handoff', description='只读获取指定任务版本的交接摘要、候选与确认决策、待办和文档锚点。',
            inputSchema={'type':'object','properties':{'task_id':{'type':'string','format':'uuid'},'revision':{'type':'integer','minimum':1,'maximum':1000001}},'required':['task_id','revision'],'additionalProperties':False},
            annotations=types.ToolAnnotations(readOnlyHint=True, destructiveHint=False)))
        return response
    async def call_tool(request):
        if request.params.name != 'get_task_handoff':
            return await call_original(request)
        try:
            arguments = request.params.arguments
            if not isinstance(arguments, dict) or set(arguments) != {'task_id','revision'}:
                raise LibraryError('task_invalid', 400)
            value = handoff_data(tasks, arguments['task_id'], arguments['revision'])
            result = types.CallToolResult(content=[types.TextContent(type='text', text=json.dumps(value, ensure_ascii=False))], structuredContent=value)
        except LibraryError as error:
            result = types.CallToolResult(content=[types.TextContent(type='text',text=json.dumps({'error':error.code}))], isError=True)
        except Exception:
            result = types.CallToolResult(content=[types.TextContent(type='text',text='{"error":"task_unavailable"}')], isError=True)
        return types.ServerResult(result)
    server.request_handlers[types.ListToolsRequest] = list_tools
    server.request_handlers[types.CallToolRequest] = call_tool
    return server


def run_mcp(database, expected_library):
    import anyio
    from mcp.server.stdio import stdio_server
    from knowledge.mcp.server import _stderr_logging
    from knowledge.mcp.service import McpReadOnlyService
    store = LibraryStore(database)
    if store.library_id != expected_library:
        raise LibraryError('task_library_changed', 409)
    tasks = TaskStore(ImportJobs(store, None))
    engine = create_engine(URL.create('sqlite+pysqlite', database=str(store.path)),
                           creator=lambda: sqlite3.connect(store.path.as_uri() + '?mode=ro', uri=True), poolclass=NullPool)
    stdin = TextIOWrapper(sys.stdin.buffer, encoding='utf-8', errors='replace')
    stdout = TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
    try:
        with redirect_stdout(sys.stderr), _stderr_logging():
            service = McpReadOnlyService(sessionmaker(bind=engine, autoflush=False))
            server = create_workbench_server(service, tasks)
            async def serve():
                async with stdio_server(stdin=anyio.wrap_file(stdin), stdout=anyio.wrap_file(stdout)) as streams:
                    await server.run(*streams, server.create_initialization_options())
            anyio.run(serve)
    finally:
        engine.dispose(); stdout.detach(); stdin.detach()
