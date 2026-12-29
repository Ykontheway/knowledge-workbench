"""由隔离 0.1.0 demo 库生成所有当前和历史单元的完整证据，不编造 revision ID。"""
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
from evidence_routes import read_evidence

snapshot_bytes = (root / "demo/snapshot.json").read_bytes()
snapshot = json.loads(snapshot_bytes)
queries = json.loads((root / "web/src/search/sample.generated.json").read_text())
if queries["snapshotSha256"] != hashlib.sha256(snapshot_bytes).hexdigest():
    raise RuntimeError("sample_snapshot_drift")
hits = {unit["id"]: {"documentId": doc["id"], "checksum": doc["checksum"], "sourceId": source["id"]}
        for source in snapshot["sources"] for doc in source["documents"] for unit in doc["units"]}
with tempfile.TemporaryDirectory(prefix="knowledge-d7-sample-") as temporary:
    built = build_demo(Path(temporary) / "demo")
    if export_demo(built.workspace).model_dump(mode="json") != snapshot:
        raise RuntimeError("sample_snapshot_drift")
    engine = create_sqlite_engine(URL.create("sqlite+pysqlite", database=str(built.database)).render_as_string(hide_password=False))
    library = KnowledgeLibrary(create_session_factory(engine))
    store = LibraryStore(built.database)
    manager = ManagementService(library)
    packets = []
    for identifier, hit in sorted(hits.items()):
        packet = read_evidence(store, manager, UUID(identifier), UUID(hit["documentId"]), hit["checksum"])
        source = next(source for source in snapshot["sources"] if source["id"] == hit["sourceId"])
        document = next(doc for doc in source["documents"] if doc["id"] == hit["documentId"])
        unit = next(unit for unit in document["units"] if unit["id"] == identifier)
        if packet["evidence"]["text"] != unit["text"] or packet["evidence"]["content_hash"] != unit["content_hash"]:
            raise RuntimeError("sample_evidence_drift")
        packet["library"] = queries["packets"][0]["library"]
        packet["document"]["locator"] = source["uri"]
        packets.append(packet)
    engine.dispose(); del manager, library; gc.collect()
payload = {"schemaVersion": 1, "packageVersion": "0.1.0", "snapshotSha256": hashlib.sha256(snapshot_bytes).hexdigest(), "packets": packets}
output = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
target = root / "web/src/evidence/sample.generated.json"
if "--check" in sys.argv:
    if not target.exists() or target.read_text(encoding="utf-8") != output:
        raise RuntimeError("sample_evidence_replay_drift")
else:
    target.write_text(output, encoding="utf-8")
print(json.dumps({"passed": True, "evidencePackets": len(packets), "anchored": all(packet["evidence"]["revision_ids"] for packet in packets)}))
