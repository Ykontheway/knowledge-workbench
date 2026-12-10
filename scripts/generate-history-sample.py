"""D9 历史/lineage 样例来自真实隔离库，只投影真实发布与状态。"""
import gc
import hashlib
import json
import sys
import tempfile
from pathlib import Path
from uuid import UUID
from knowledge.demo import build_demo, export_demo
from knowledge.application import KnowledgeLibrary
from knowledge.storage import create_sqlite_engine, create_session_factory
from knowledge.api.management_service import ManagementService
from sqlalchemy.engine import URL
root = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(root / "runtime"))
from library_store import LibraryStore
from history_routes import read_history
snapshot_bytes = (root / "demo/snapshot.json").read_bytes()
snapshot = json.loads(snapshot_bytes)
identity = json.loads((root / "web/src/search/sample.generated.json").read_text())["packets"][0]["library"]
packets = []
with tempfile.TemporaryDirectory(prefix="knowledge-d9-sample-") as temporary:
    built = build_demo(Path(temporary) / "demo")
    if export_demo(built.workspace).model_dump(mode="json") != snapshot:
        raise RuntimeError("sample_snapshot_drift")
    engine = create_sqlite_engine(URL.create("sqlite+pysqlite", database=str(built.database)).render_as_string(hide_password=False))
    library = KnowledgeLibrary(create_session_factory(engine))
    store = LibraryStore(built.database); manager = ManagementService(library)
    for source in snapshot["sources"]:
        lineages = sorted({unit["lineage_id"] for doc in source["documents"] for unit in doc["units"]})
        for doc in source["documents"]:
            for resource, lineage in [("versions", None), ("units", None), *[("lineage", UUID(l)) for l in lineages]]:
                packet = read_history(store, manager, UUID(doc["id"]), doc["checksum"], resource, 100, 0, lineage)
                if packet["total"] != len(packet["items"]) or packet["headDocumentId"] != source["head_document_id"]:
                    raise RuntimeError("sample_history_drift")
                for item in packet["items"]:
                    version = next(d for d in source["documents"] if d["id"] == item["documentId"])
                    if item["checksum"] != version["checksum"]:
                        raise RuntimeError("sample_history_drift")
                    if resource != "versions":
                        unit = next(u for u in version["units"] if u["id"] == item["unitId"])
                        if (item["status"], item["contentHash"]) != (unit["status"], unit["content_hash"]):
                            raise RuntimeError("sample_history_drift")
                packet["library"] = identity; packets.append(packet)
    engine.dispose(); del manager, library; gc.collect()
payload = {"schemaVersion": 1, "packageVersion": "0.1.0", "snapshotSha256": hashlib.sha256(snapshot_bytes).hexdigest(), "packets": packets}
output = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
target = root / "web/src/history/sample.generated.json"
if "--check" in sys.argv:
    if not target.exists() or target.read_text(encoding="utf-8") != output:
        raise RuntimeError("sample_history_replay_drift")
else:
    target.parent.mkdir(parents=True, exist_ok=True); target.write_text(output, encoding="utf-8")
print(json.dumps({"passed": True, "historyPackets": len(packets)}))
