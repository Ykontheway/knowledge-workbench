"""D15 只生成固定宿主入口与当前资料库绑定的配置，不写客户端设置。"""
import importlib.util
import json
import os
import sys
from pathlib import Path

CLIENTS = ('cursor', 'claude-code')


def runtime_command(store):
    stable = os.environ.get('KNOWLEDGE_MCP_CONFIG')
    if stable:
        value = json.loads(stable)
        if set(value) != {'command', 'prefix'} or not isinstance(value['command'], str) or not Path(value['command']).is_absolute() or not isinstance(value['prefix'], list) or len(value['prefix']) != 3 or value['prefix'][0] != '--mcp-installed' or value['prefix'][1] != '--installation' or not isinstance(value['prefix'][2], str) or not Path(value['prefix'][2]).is_absolute():
            raise ValueError('stable_mcp_configuration_invalid')
        return value['command'], value['prefix'] + ['--database', str(store.path), '--library-id', store.library_id]
    executable = str(Path(sys.executable).absolute())
    prefix = [] if getattr(sys, 'frozen', False) else [str(Path(__file__).with_name('entry.py').resolve())]
    return executable, prefix + ['--mcp', '--database', str(store.path), '--library-id', store.library_id]


def client_configs(store):
    store.check_identity()
    command, args = runtime_command(store)
    config = {'mcpServers': {'knowledge': {'type': 'stdio', 'command': command, 'args': args}}}
    return {'schemaVersion': 1, 'libraryId': store.library_id, 'mcpAvailable': importlib.util.find_spec('mcp') is not None,
            'readOnly': True, 'clients': [{'client': 'cursor', 'filename': '.cursor/mcp.json', 'config': config},
                                        {'client': 'claude-code', 'filename': '.mcp.json', 'config': config}]}
