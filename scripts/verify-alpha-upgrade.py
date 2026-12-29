"""在隔离临时目录依次运行两个真实安装应用，核对旧数据及升级恢复点。"""
from __future__ import annotations
import argparse
from contextlib import closing
from datetime import UTC, datetime
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import zipfile


def records(path, table, fields):
    with closing(sqlite3.connect(path.as_uri() + '?mode=ro', uri=True)) as db:
        columns = {row[1] for row in db.execute(f'PRAGMA table_info({table})')}
        selected = [field for field in fields if field in columns]
        assert 'id' in selected, 'record_identity_required'
        return {row[0]: row for row in db.execute(f'SELECT {",".join(selected)} FROM {table}')}


def snapshot(data):
    library = data / 'libraries/workbench.db'
    managed = library.parent / (library.name + '.workbench-imports')
    return dict(
        documents=records(library, 'documents', ('id', 'checksum')),
        evidence=records(library, 'knowledge_units', ('id', 'document_id', 'content', 'text', 'content_hash', 'checksum', 'ordinal')),
        tasks=records(managed / 'tasks/tasks.sqlite3', 'tasks', ('id', 'revision', 'payload', 'result')),
        files={str(path.relative_to(managed)): hashlib.sha256(path.read_bytes()).hexdigest() for path in managed.rglob('*.md')},
        launcher=hashlib.sha256((data / 'mcp/launcher' / ('knowledge-runtime.exe' if sys.platform == 'win32' else 'knowledge-runtime')).read_bytes()).hexdigest(),
    )


def launch(executable, data, expected):
    env = {key: value for key, value in os.environ.items() if not key.startswith('KNOWLEDGE_') and key not in ('PYTHONPATH', 'VIRTUAL_ENV')}
    env.update(KNOWLEDGE_ALPHA_SMOKE='1', KNOWLEDGE_ALPHA_SMOKE_DATA=str(data))
    args = [str(executable)]
    if os.environ.get('KNOWLEDGE_ELECTRON_TEST_NO_SANDBOX') == '1': args.append('--no-sandbox')
    result = subprocess.run(args, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, timeout=240)
    assert result.returncode == 0, 'installed_application_failed:' + result.stderr.decode('utf-8', errors='replace')[-1500:]
    acceptance = json.loads((data / 'acceptance.json').read_text())
    assert acceptance['status'] == 'passed' and acceptance['version'] == expected, 'installed_version_mismatch'
    return acceptance


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--previous-app', type=Path, required=True)
    parser.add_argument('--current-app', type=Path, required=True)
    parser.add_argument('--previous-version', default='0.1.0-alpha.1')
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    version = json.loads((Path(__file__).resolve().parent.parent / 'package.json').read_text())['version']
    with tempfile.TemporaryDirectory(prefix='knowledge-real-upgrade-') as temporary:
        data = Path(temporary).resolve()
        old = launch(args.previous_app.resolve(strict=True), data, args.previous_version)
        before = snapshot(data)
        assert before['tasks'] and before['evidence'] and before['files'], 'previous_application_seed_required'
        new = launch(args.current_app.resolve(strict=True), data, version)
        after = snapshot(data)
        for group in ('documents', 'evidence', 'tasks', 'files'):
            assert all(after[group].get(key) == value for key, value in before[group].items()), 'upgrade_changed_' + group
        assert before['launcher'] == after['launcher'], 'stable_mcp_launcher_replaced'
        marker = json.loads((data / 'workbench-version.json').read_text())
        assert marker['version'] == version and marker['dataFormat'] == 1, 'upgrade_marker_failed'
        backups = list((data / 'backups').glob('before-' + version + '-*.knwb'))
        assert len(backups) == 1, 'upgrade_recovery_point_required'
        with zipfile.ZipFile(backups[0]) as archive:
            manifest = json.loads(archive.read('manifest.json'))
            for name, metadata in manifest['files'].items():
                payload = archive.read(name)
                assert len(payload) == metadata['bytes'] and hashlib.sha256(payload).hexdigest() == metadata['sha256'], 'recovery_point_integrity'
            assert manifest['counts']['tasks'] == len(before['tasks']), 'recovery_point_previous_tasks'
        report = dict(schemaVersion=1, status='passed', version=version, previousVersion=old['version'], sourceCommit=new['sourceCommit'],
                      platform=sys.platform, architecture=new['architecture'], checks=['two_real_installed_applications', 'previous_documents_preserved',
                      'previous_evidence_identity_preserved', 'previous_task_revision_and_checksum_preserved', 'managed_files_preserved',
                      'stable_mcp_launcher_preserved', 'upgrade_marker_updated', 'previous_data_recovery_point_integrity'],
                      counts={group: len(before[group]) for group in ('documents', 'evidence', 'tasks', 'files')},
                      nativeInteractionVerified=False, failureRollbackVerified=False, checkedAt=datetime.now(UTC).isoformat())
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(json.dumps(report, ensure_ascii=False))


if __name__ == '__main__': main()
