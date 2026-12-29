"""Stable bootstrap: resolve an atomic installation pointer, then inherit stdio.

The bootstrap belongs to the external client. It never starts the desktop UI or API.
Old runtime directories are retained so a running client can finish across upgrades.
"""
import json
import os
import re
import subprocess
import sys
from pathlib import Path


def installed_command(installation: Path):
    root = installation.resolve(strict=True)
    pointer = root / 'current.json'
    if pointer.is_symlink() or pointer.stat().st_size > 4096:
        raise ValueError('mcp_pointer_invalid')
    data = json.loads(pointer.read_text(encoding='utf-8'))
    if set(data) != {'schemaVersion', 'release'} or data['schemaVersion'] != 1 or not isinstance(data['release'], str) or not re.fullmatch(r'[a-f0-9]{64}', data['release']):
        raise ValueError('mcp_pointer_invalid')
    directory = root / 'runtimes' / data['release']
    executable = directory / ('knowledge-runtime.exe' if os.name == 'nt' else 'knowledge-runtime')
    if directory.is_symlink() or executable.is_symlink() or executable.resolve(strict=True).parent != directory or not executable.is_file():
        raise ValueError('mcp_installation_invalid')
    if directory.parent.is_symlink() or directory.parent.resolve() != root / 'runtimes':
        raise ValueError('mcp_installation_invalid')
    return str(executable)


def run_installed(installation: Path, database: Path, library_id: str | None) -> int:
    try:
        if not library_id or not re.fullmatch(r'[a-f0-9]{64}', library_id) or not database.is_absolute():
            raise ValueError('mcp_binding_invalid')
        command = installed_command(installation)
        # No shell, stdout logging, API process, global client config or process-group cleanup.
        env = dict(os.environ, PYINSTALLER_RESET_ENVIRONMENT='1')
        return subprocess.call([command, '--mcp', '--database', str(database), '--library-id', library_id], env=env)
    except (OSError, ValueError, KeyError, TypeError, json.JSONDecodeError):
        print('{"error":"mcp_installation_unavailable"}', file=sys.stderr)
        return 1
