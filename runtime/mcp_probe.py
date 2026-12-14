"""D16 固定宿主命令的真实 stdio 自检；不冒充已接入的 AI 客户端。"""
import tempfile
import os
from datetime import UTC, datetime, timedelta
from threading import Lock
from library_store import LibraryError
from client_config import runtime_command
from mcp_bridge import handoff_data

READ_TOOLS = {'search', 'build_context', 'get_evidence', 'get_lineage', 'compare_documents', 'get_task_handoff'}


class McpProbe:
    def __init__(self, tasks):
        self.tasks = tasks
        self.lock = Lock()

    def run(self, query, task_id=None, revision=None):
        if not self.lock.acquire(False):
            raise LibraryError('mcp_probe_busy', 409)
        try:
            import anyio
            return anyio.run(self._run, query, task_id, revision)
        except LibraryError:
            raise
        except ImportError:
            return self.failure('mcp_dependency_missing')
        except Exception:
            return self.failure('mcp_probe_unavailable')
        finally:
            self.lock.release()

    def failure(self, code):
        return dict(schemaVersion=1, scope='host-stdio', clientVerified=False, status='failed', error=code,
                    libraryId=self.tasks.store.library_id, tools=[], checks=[], checkedAt=datetime.now(UTC).isoformat())

    async def _run(self, query, task_id, revision):
        import anyio
        from mcp import ClientSession, StdioServerParameters
        from mcp.client.stdio import stdio_client
        from knowledge.mcp.models import SearchDTO, EvidenceDTO
        self.tasks.store.check_identity()
        task = handoff_data(self.tasks, task_id, revision) if task_id else None
        executable, args = runtime_command(self.tasks.store)
        env = {k: v for k,v in os.environ.items() if k in {'PATH','SYSTEMROOT','WINDIR','TEMP','TMP','LANG','LC_ALL','PYTHONUTF8','PYTHONIOENCODING'}}
        parameters = StdioServerParameters(command=executable, args=args, env=env)
        with tempfile.TemporaryFile(mode='w+', encoding='utf-8') as errors, anyio.fail_after(25):
            async with stdio_client(parameters, errlog=errors) as streams:
                async with ClientSession(*streams, read_timeout_seconds=timedelta(seconds=15)) as session:
                    init = await session.initialize()
                    listed = await session.list_tools()
                    tools = [tool.name for tool in listed.tools]
                    if set(tools) != READ_TOOLS or len(tools) != len(READ_TOOLS):
                        return self.failure('mcp_tool_list_invalid')
                    inputs = {'query': query, 'top_k': 5, 'candidate_limit': 10}
                    if task: inputs['source_id'] = task['document']['sourceId']
                    result = await session.call_tool('search', inputs)
                    if result.isError: return self.failure('mcp_search_failed')
                    search = SearchDTO.model_validate(result.structuredContent)
                    evidence = None
                    if search.hits:
                        hit = search.hits[0]
                        response = await session.call_tool('get_evidence', {'unit_id':str(hit.unit_id)})
                        if response.isError: return self.failure('mcp_evidence_failed')
                        evidence = EvidenceDTO.model_validate(response.structuredContent)
                        if evidence.model_dump() != {key: value for key,value in hit.model_dump().items() if key in EvidenceDTO.model_fields}:
                            return self.failure('mcp_evidence_changed')
                    if task and not search.hits: return self.failure('mcp_task_search_empty')
                    if task and any(str(hit.document_id) != task['document']['id'] or hit.document_checksum != task['document']['checksum'] for hit in search.hits):
                        return self.failure('mcp_task_evidence_changed')
                    remote = None
                    if task:
                        response = await session.call_tool('get_task_handoff', {'task_id':task_id,'revision':revision})
                        if response.isError or response.structuredContent != task: return self.failure('mcp_handoff_changed')
                        remote = response.structuredContent
        self.tasks.store.check_identity()
        if task and handoff_data(self.tasks, task_id, revision) != task:
            return self.failure('mcp_handoff_changed')
        return dict(schemaVersion=1, scope='host-stdio', clientVerified=False, status='passed', error=None,
            libraryId=self.tasks.store.library_id, tools=tools, serverName=init.serverInfo.name,
            checks=['initialize','tools/list','search'] + (['get_evidence','evidence_sha256'] if evidence else []) + (['get_task_handoff','task_version','handoff_sha256'] if task else []),
            checkedAt=datetime.now(UTC).isoformat(), hitCount=len(search.hits),
            evidence={'unitId':str(evidence.unit_id),'documentId':str(evidence.document_id),'documentChecksum':evidence.document_checksum,'contentHash':evidence.content_hash} if evidence else None,
            task=remote and {key: remote[key] for key in ['taskId','taskRevision','handoffSha256','document']})
