"""工作台 Python 运行时；诊断结果不包含路径、凭据或原始异常。"""

from __future__ import annotations

import argparse
import importlib
import json
import platform
import sqlite3
import sys
from pathlib import Path


def diagnose() -> dict:
    checks = {"python": "ready" if sys.version_info >= (3, 11) else "incompatible"}
    version = None
    try:
        from knowledge import __version__
        version = __version__
        checks["package"] = "ready" if version == "0.1.0" else "incompatible"
    except ImportError:
        checks["package"] = "missing"
    for name, modules in {"api": ("fastapi", "uvicorn"), "mcp": ("mcp",)}.items():
        try:
            for module in modules:
                importlib.import_module(module)
            checks[name] = "ready"
        except Exception:
            checks[name] = "missing"
    try:
        with sqlite3.connect(":memory:") as database:
            database.execute("CREATE VIRTUAL TABLE probe USING fts5(body)")
            database.execute("INSERT INTO probe VALUES ('knowledge runtime')")
            assert database.execute("SELECT count(*) FROM probe WHERE probe MATCH 'knowledge'").fetchone()[0] == 1
        checks["fts5"] = "ready"
    except Exception:
        checks["fts5"] = "missing"
    return {
        "schemaVersion": 1,
        "status": "ready" if all(checks[k] == "ready" for k in ("python", "package", "api", "fts5")) else "blocked",
        "pythonVersion": platform.python_version(),
        "packageVersion": version,
        "platform": sys.platform,
        "architecture": platform.machine().lower(),
        "frozen": bool(getattr(sys, "frozen", False)),
        "checks": checks,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Knowledge 工作台运行时小样")
    action = parser.add_mutually_exclusive_group()
    action.add_argument("--diagnose", action="store_true")
    action.add_argument("--import-source", type=Path)
    action.add_argument("--serve", action="store_true")
    action.add_argument("--mcp", action="store_true")
    action.add_argument("--mcp-installed", action="store_true")
    action.add_argument("--backup", type=Path)
    action.add_argument("--inspect-backup", type=Path)
    action.add_argument("--restore-backup", type=Path)
    action.add_argument("--recover-backup", action="store_true")
    parser.add_argument("--installation", type=Path)
    parser.add_argument("--library-id")
    parser.add_argument("--database", type=Path)
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    if args.backup or args.inspect_backup or args.restore_backup or args.recover_backup:
        from backup_store import backup, inspect, restore, recover, BackupError
        if not args.inspect_backup and args.database is None:
            parser.error("备份恢复需要 --database")
        try:
            value = (inspect(args.inspect_backup) if args.inspect_backup else backup(args.database, args.backup)
                     if args.backup else restore(args.database, args.restore_backup) if args.restore_backup else recover(args.database))
            print(json.dumps(value, ensure_ascii=False)); return 0
        except BackupError as exc:
            print(json.dumps({'error': str(exc)})); return 1
        except Exception:
            print(json.dumps({'error': 'backup_operation_failed'})); return 1
    if args.mcp_installed:
        if args.installation is None or args.database is None:
            parser.error("稳定 MCP 入口需要 --installation 和 --database")
        from installed_mcp import run_installed
        return run_installed(args.installation, args.database, args.library_id)
    if not args.serve and not args.mcp and args.import_source is None:
        report = diagnose()
        print(json.dumps(report, ensure_ascii=False))
        return 0 if report["status"] == "ready" else 1
    if args.database is None:
        parser.error("导入或启动服务时需要 --database")
    if diagnose()["status"] != "ready":
        print(json.dumps({"error": "runtime_not_ready"}), file=sys.stderr if args.mcp else sys.stdout)
        return 1
    try:
        if args.mcp:
            from mcp_bridge import run_mcp
            run_mcp(args.database, args.library_id)
        elif args.serve:
            from windows_job import contain_api_process
            contain_api_process()
            from workbench_server import run_workbench_server
            run_workbench_server(args.database, port=args.port)
        else:
            from sqlalchemy.engine import URL
            from knowledge.application import KnowledgeLibrary
            from knowledge.storage import create_schema, create_session_factory, create_sqlite_engine
            url = URL.create("sqlite+pysqlite", database=str(args.database.resolve()))
            engine = create_sqlite_engine(url.render_as_string(hide_password=False))
            try:
                create_schema(engine)
                report = KnowledgeLibrary(create_session_factory(engine)).import_path(args.import_source)
                print(json.dumps({"imported": len(report.imported), "skipped": len(report.skipped)}))
            finally:
                engine.dispose()
        return 0
    except Exception:
        print(json.dumps({"error": "runtime_operation_failed"}), file=sys.stderr if args.mcp else sys.stdout)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
