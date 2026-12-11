"""真实隔离库预置上下文；在生成前将测试库位置改为公开 URI，正文与版本不变。"""
import gc
import hashlib
import json
import sqlite3
import sys
import tempfile
from datetime import datetime
from pathlib import Path
from knowledge.demo import build_demo, export_demo
from knowledge import KnowledgeLibrary
from knowledge.storage import create_sqlite_engine, create_session_factory
from sqlalchemy.engine import URL

root = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(root / "runtime"))
from library_store import LibraryStore
from context_routes import build_context

snapshot_bytes = (root / "demo/snapshot.json").read_bytes()
snapshot = json.loads(snapshot_bytes)
queries = ("健康检查", "回滚", "order-service", "无匹配演示ZXQ928")
presets = ((8000, 5), (8000, 1), (500, 5), (0, 5))
with tempfile.TemporaryDirectory(prefix="knowledge-d11-") as temporary:
    built = build_demo(Path(temporary) / "demo")
    if export_demo(built.workspace).model_dump(mode="json") != snapshot:
        raise RuntimeError("sample_snapshot_drift")
    with sqlite3.connect(built.database) as connection:
        for source in snapshot["sources"]:
            connection.execute("UPDATE sources SET uri=? WHERE id=?", (source["uri"], source["id"].replace("-", "")))
            connection.execute("UPDATE documents SET locator=? WHERE source_id=?", (source["uri"], source["id"].replace("-", "")))
    engine = create_sqlite_engine(URL.create("sqlite+pysqlite", database=str(built.database)).render_as_string(hide_password=False))
    library = KnowledgeLibrary(create_session_factory(engine))
    store = LibraryStore(built.database)
    identity = json.loads((root / "web/src/search/sample.generated.json").read_text())["packets"][0]["library"]
    packets = []
    for query in queries:
        for chars, units in presets:
            result = build_context(store, library, {"query": query, "maxChars": chars, "maxUnits": units}, at=datetime.fromisoformat(snapshot["as_of"]))
            result["library"] = identity
            for block in result["packet"]["blocks"]:
                citation = block["citation"]
                source = next(s for s in snapshot["sources"] if s["id"] == citation["source_id"])
                doc = next(d for d in source["documents"] if d["id"] == citation["document_id"])
                unit = next(u for u in doc["units"] if u["id"] == citation["knowledge_unit_id"])
                if (doc["id"] != source["head_document_id"] or unit["status"] != "active" or unit["text"] != citation["quote"]
                        or doc["checksum"] != block["document_checksum"] or block["source_uri"] != source["uri"]):
                    raise RuntimeError("sample_context_drift")
            packets.append(result)
    engine.dispose(); del library; gc.collect()
payload = {"schemaVersion": 1, "packageVersion": "0.1.0", "snapshotSha256": hashlib.sha256(snapshot_bytes).hexdigest(), "packets": packets}
output = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
if temporary in output or "/workspace/" in output or "/Users/" in output:
    raise RuntimeError("sample_private_path")
target = root / "web/src/context/sample.generated.json"
if "--check" in sys.argv:
    if not target.exists() or target.read_text(encoding="utf-8") != output:
        raise RuntimeError("sample_context_replay_drift")
else:
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(output, encoding="utf-8")
print(json.dumps({"passed": True, "packets": len(packets), "blockCounts": [len(p["packet"]["blocks"]) for p in packets]}))
