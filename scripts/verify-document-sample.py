"""D8 核对全部公开文档的可还原全文，与发行快照逐字一致。"""
import gc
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
from document_routes import read_document
snapshot = json.loads((root / "demo/snapshot.json").read_text())
with tempfile.TemporaryDirectory(prefix="knowledge-d8-sample-") as temporary:
    demo = build_demo(Path(temporary)/"demo")
    if export_demo(demo.workspace).model_dump(mode="json") != snapshot: raise RuntimeError("sample_snapshot_drift")
    engine = create_sqlite_engine(URL.create("sqlite+pysqlite", database=str(demo.database)).render_as_string(hide_password=False))
    library = KnowledgeLibrary(create_session_factory(engine)); manager = ManagementService(library); store = LibraryStore(demo.database)
    count = 0
    for source in snapshot["sources"]:
        for document in source["documents"]:
            packet = read_document(store, manager, UUID(document["id"]), document["checksum"])
            if packet["content"]["status"] != "ready" or packet["content"]["text"] != document["content"] or packet["source"]["id"] != source["id"]:
                raise RuntimeError("sample_document_content_drift")
            count += 1
    engine.dispose(); del manager, library; gc.collect()
print(json.dumps({"passed":True,"documents":count,"fullContentMatchesSnapshot":True}))
