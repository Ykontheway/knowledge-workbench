"""D17：校验两个客户端导出的 JSONL，原始记录来源需人工核实。"""
import argparse
import json
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'runtime'))
from client_receipts import compare_receipts, MAX_TRACE_BYTES
from library_store import LibraryStore
from import_jobs import ImportJobs
from task_store import TaskStore
from mcp_bridge import handoff_data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--database', type=Path, required=True)
    parser.add_argument('--task-id', required=True)
    parser.add_argument('--revision', type=int, required=True)
    parser.add_argument('--claude-trace', type=Path, required=True)
    parser.add_argument('--cursor-trace', type=Path, required=True)
    parser.add_argument('--claude-version', required=True)
    parser.add_argument('--cursor-version', required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    try:
        if args.output.exists() or args.output.is_symlink(): raise ValueError('client_output_exists')
        for version in (args.claude_version, args.cursor_version):
            if not version.strip() or len(version) > 120 or any(ord(c)<32 for c in version): raise ValueError('client_version_invalid')
        jobs = ImportJobs(LibraryStore(args.database), None)
        try:
            tasks = TaskStore(jobs); expected = handoff_data(tasks, args.task_id, args.revision)
            raw = []
            for path in (args.claude_trace, args.cursor_trace):
                with path.open('rb') as file: raw.append(file.read(MAX_TRACE_BYTES + 1))
            result = compare_receipts(*raw, {'claude-code':args.claude_version,'cursor':args.cursor_version}, expected)
            if expected != handoff_data(tasks, args.task_id, args.revision): raise ValueError('client_handoff_changed')
            with args.output.open('x', encoding='utf-8') as file: file.write(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
            print(json.dumps({'validationStatus':'matched','clientVerified':False,'provenanceReviewRequired':True}))
        finally: jobs.close()
        return 0
    except Exception:
        print(json.dumps({'validationStatus':'unconfirmed','clientVerified':False,'error':'client_trace_not_confirmed'})); return 1


if __name__ == '__main__': raise SystemExit(main())
