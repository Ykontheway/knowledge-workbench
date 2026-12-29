"""工作台单文件导入；使用上游版本／知识单元语义，绑定启动时的数据库。"""
from __future__ import annotations

import hashlib
import os
import re
import tempfile
import unicodedata
from pathlib import Path
from threading import Lock

from knowledge.application import KnowledgeLibrary
from knowledge.ingestion.normalization import normalize_text
from knowledge.storage import create_session_factory

from library_store import LibraryError, LibraryStore

MAX_BYTES = 1024 * 1024
EXTENSIONS = (".md", ".markdown", ".txt")


def validate_filename(value: str) -> str:
    name = unicodedata.normalize("NFC", value)
    if (not name or len(name.encode("utf-8")) > 240 or name != name.strip()
            or name.endswith(".") or re.search(r'[<>:"/\\|?*\x00-\x1f\x7f]', name)
            or any(unicodedata.category(c) == "Cf" for c in name)
            or re.fullmatch(r"(?i:con|prn|aux|nul|com[1-9]|lpt[1-9])", name.split(".")[0])):
        raise LibraryError("import_filename_invalid", 400)
    if Path(name).suffix.lower() not in EXTENSIONS:
        raise LibraryError("import_format_unsupported", 415)
    return name


class ImportService:
    def __init__(self, store: LibraryStore, engine):
        self.store, self.engine = store, engine
        self.lock = Lock()
        self.directory = store.path.parent / (store.path.name + ".workbench-imports")
        self.library = KnowledgeLibrary(create_session_factory(engine))

    def import_file(self, filename: str, body: bytes) -> dict:
        name = validate_filename(filename)
        validate_body(body)
        if not self.lock.acquire(blocking=False):
            raise LibraryError("import_busy", 409)
        temporary = None
        try:
            self.store.check_identity()
            folder = self.directory / hashlib.sha256(name.encode("utf-8")).hexdigest()
            target = folder / name
            if any(p.is_symlink() for p in (self.directory, folder, target)):
                raise LibraryError("import_storage_unavailable")
            folder.mkdir(parents=True, exist_ok=True)
            if folder.resolve() != folder:
                raise LibraryError("import_storage_unavailable")
            # 先关闭临时文件再 replace，兼容 Windows；同名上传使用稳定的来源路径。
            with tempfile.NamedTemporaryFile(dir=folder, prefix=".upload-", delete=False) as stream:
                temporary = Path(stream.name)
                stream.write(body)
            os.replace(temporary, target)
            temporary = None
            self.store.check_identity()
            result = self.library.import_path(target).imported[0].result
            self.store.check_identity()
            document = result.ingestion.document
            info = self.store.page("sources", 1, 0)["library"]
            return {"schemaVersion": 1, "status": "completed", "filename": name,
                    "bytes": len(body), "library": info,
                    "document": {"id": str(document.id), "sourceId": str(document.source_id),
                                 "checksum": document.checksum, "contentType": document.content_type.value,
                                 "unitCount": len(result.units), "created": result.ingestion.created,
                                 "reverted": result.reverted}}
        except LibraryError:
            raise
        except Exception:
            # 上游导入包含多次事务；异常时不能宣称整个导入已回滚。
            raise LibraryError("import_result_unconfirmed") from None
        finally:
            try:
                if temporary is not None:
                    temporary.unlink(missing_ok=True)
            except OSError:
                # 清理失败保留原始导入错误，不能让后续导入永久处于忙状态。
                pass
            finally:
                self.lock.release()


def validate_body(body: bytes):
    if len(body) > MAX_BYTES:
        raise LibraryError("import_too_large", 413)
    try:
        content = body.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise LibraryError("import_encoding_invalid", 422) from None
    if "\x00" in content or not normalize_text(content).strip():
        raise LibraryError("import_content_empty_or_binary", 422)
