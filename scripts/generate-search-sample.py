"""从 0.1.0 的确定性 demo 库生成 D6 预置 lexical/active 查询回放。"""
import gc
import hashlib
import json
import sys
import tempfile
from datetime import datetime
from pathlib import Path
from knowledge.demo import build_demo, export_demo
from knowledge.application import KnowledgeLibrary
from knowledge.storage import create_sqlite_engine, create_session_factory
from sqlalchemy.engine import URL

root = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(root / "runtime"))
from library_store import LibraryStore
from search_routes import search_library

snapshot_bytes = (root / "demo/snapshot.json").read_bytes()
snapshot = json.loads(snapshot_bytes)
queries = ("健康检查", "回滚", "order-service", "无匹配演示ZXQ928")
with tempfile.TemporaryDirectory(prefix="knowledge-d6-sample-") as temporary:
    built = build_demo(Path(temporary) / "demo")
    actual = export_demo(built.workspace).model_dump(mode="json")
    if actual != snapshot:
        raise RuntimeError("sample_snapshot_drift")
    engine = create_sqlite_engine(URL.create("sqlite+pysqlite", database=str(built.database)).render_as_string(hide_password=False))
    library = KnowledgeLibrary(create_session_factory(engine))
    store = LibraryStore(built.database)
    packets = []
    for query in queries:
        packet = search_library(store, library, query, at=datetime.fromisoformat(snapshot["as_of"]))
        packet["library"] = {"id": "knowledge-public-snapshot-v1", "mode": "sample", "label": "Knowledge 公开样例", "databasePath": None,
                             "sourceCount": len(snapshot["sources"]), "documentCount": sum(len(s["documents"]) for s in snapshot["sources"]), "capturedAt": snapshot["as_of"]}
        for hit in packet["hits"]:
            source = next(s for s in snapshot["sources"] if s["id"] == hit["sourceId"])
            document = next(d for d in source["documents"] if d["id"] == hit["documentId"])
            unit = next(u for u in document["units"] if u["id"] == hit["unitId"])
            if document["id"] != source["head_document_id"] or unit["status"] != "active" or not unit["text"].startswith(hit["excerpt"]):
                raise RuntimeError("sample_hit_drift")
            hit["locator"] = source["uri"]
        packets.append(packet)
    engine.dispose(); del library; gc.collect()
payload = {"schemaVersion": 1, "packageVersion": "0.1.0", "snapshotSha256": hashlib.sha256(snapshot_bytes).hexdigest(), "packets": packets}
text = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
target = root / "web/src/search/sample.generated.json"
if "--check" in sys.argv:
    if not target.exists() or target.read_text(encoding="utf-8") != text:
        raise RuntimeError("sample_query_replay_drift")
else:
    target.write_text(text, encoding="utf-8")
print(json.dumps({"passed": True, "queries": len(packets), "hitCounts": [len(p["hits"]) for p in packets]}))
