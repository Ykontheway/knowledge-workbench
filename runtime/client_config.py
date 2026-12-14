"""D15 只生成固定宿主入口与当前资料库绑定的配置，不写客户端设置。"""
import importlib.util
import sys
from pathlib import Path

CLIENTS = ('cursor', 'claude-code')


def runtime_command(store):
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
