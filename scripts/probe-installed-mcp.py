"""Real external SDK session: start before UI exit, call tools after UI exit."""
import json
import sys
from pathlib import Path
import anyio
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


async def main():
    config = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))['mcpServers']['knowledge']
    params = StdioServerParameters(command=config['command'], args=config['args'])
    with anyio.fail_after(70):
        async with stdio_client(params) as streams:
            async with ClientSession(*streams) as session:
                await session.initialize()
                tools = await session.list_tools()
                assert len(tools.tools) == 6
                print('EXTERNAL_MCP_READY', flush=True)
                await anyio.to_thread.run_sync(sys.stdin.readline)
                search = await session.call_tool('search', {'query': 'knowledge', 'top_k': 5, 'candidate_limit': 10})
                assert not search.isError and search.structuredContent['hits']
                hit = search.structuredContent['hits'][0]
                evidence = await session.call_tool('get_evidence', {'unit_id': hit['unit_id']})
                assert not evidence.isError
                print(json.dumps(dict(status='passed', scope='external-sdk-after-ui-exit', clientVerified=False, checks=('initialize_before_exit', 'list_six_tools', 'search_after_exit', 'evidence_after_exit'))), flush=True)


if __name__ == '__main__': anyio.run(main)
