"""D10 差异样例：隔离库 compare_documents，逐侧核对原文和证据锚点。"""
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
from knowledge.mcp.service import McpReadOnlyService
from sqlalchemy.engine import URL
root = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(root / "runtime"))
from library_store import LibraryStore
from diff_routes import read_diff
snapshot_bytes = (root / "demo/snapshot.json").read_bytes()
snapshot = json.loads(snapshot_bytes)
identity = json.loads((root / "web/src/search/sample.generated.json").read_text())["packets"][0]["library"]
evidence = {p["evidence"]["unit_id"]: p["evidence"] for p in json.loads((root / "web/src/evidence/sample.generated.json").read_text())["packets"]}
packets = []
with tempfile.TemporaryDirectory(prefix="knowledge-d10-sample-") as temporary:
    built = build_demo(Path(temporary) / "demo")
    if export_demo(built.workspace).model_dump(mode="json") != snapshot:
        raise RuntimeError("sample_snapshot_drift")
    engine = create_sqlite_engine(URL.create("sqlite+pysqlite", database=str(built.database)).render_as_string(hide_password=False))
    factory = create_session_factory(engine); library = KnowledgeLibrary(factory)
    store = LibraryStore(built.database); manager = ManagementService(library); comparator = McpReadOnlyService(factory)
    for source in snapshot["sources"]:
        for old in source["documents"]:
            for new in source["documents"]:
                packet = read_diff(store, manager, comparator, UUID(old["id"]), UUID(new["id"]), old["checksum"], new["checksum"],100,0)
                if packet["total"] != len(packet["items"]) or packet["total"] != sum(packet["counts"].values()):
                    raise RuntimeError("sample_diff_drift")
                for item in packet["items"]:
                    for side, doc in [("old",old),("new",new)]:
                        unit = item[side]
                        if unit is None: continue
                        saved = next(u for u in doc["units"] if u["id"] == unit["unitId"])
                        anchor = evidence[unit["unitId"]]
                        if (unit["text"],unit["contentHash"],unit["lineageId"]) != (saved["text"],saved["content_hash"],saved["lineage_id"]) or anchor["text"] != unit["text"] or not anchor["revision_ids"]:
                            raise RuntimeError("sample_diff_drift")
                packet["library"] = identity; packets.append(packet)
    for source in snapshot["sources"]:
        for expected in source["diffs"]:
            actual = next(p for p in packets if p["oldDocument"]["id"] == expected["from_document_id"] and p["newDocument"]["id"] == expected["to_document_id"])
            if actual["counts"] != expected["counts"]:
                raise RuntimeError("sample_diff_counts_drift")
    engine.dispose(); del manager, comparator, library; gc.collect()
payload = {"schemaVersion":1,"packageVersion":"0.1.0","snapshotSha256":hashlib.sha256(snapshot_bytes).hexdigest(),"packets":packets}
output = json.dumps(payload,ensure_ascii=False,indent=2)+"\n"
target = root / "web/src/comparison/sample.generated.json"
if "--check" in sys.argv:
    if not target.exists() or target.read_text(encoding="utf-8") != output:
        raise RuntimeError("sample_diff_replay_drift")
else:
    target.parent.mkdir(parents=True,exist_ok=True); target.write_text(output,encoding="utf-8")
print(json.dumps({"passed":True,"diffPackets":len(packets),"kinds":sorted({item["kind"] for p in packets for item in p["items"]})}))
