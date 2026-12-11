"""保留运行时小样的文件权限和符号链接；仅作为 CI 测试产物。"""
import hashlib
import json
import platform
import sys
import tarfile
from pathlib import Path

root = Path(__file__).resolve().parent.parent
folder = root / ".runtime" / "dist" / "knowledge-runtime"
samples = root / "verification" / "runtime-samples"
samples.mkdir(parents=True, exist_ok=True)
target = samples / f"knowledge-runtime-d10-{sys.platform}-{platform.machine().lower()}.tar.gz"
with tarfile.open(target, "w:gz") as archive:
    archive.add(folder, arcname="knowledge-runtime")
manifest = {"file": target.name, "sha256": hashlib.sha256(target.read_bytes()).hexdigest(), "platform": sys.platform, "architecture": platform.machine().lower(), "purpose": "D11 测试小样，非安装版"}
target.with_suffix(".json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(json.dumps(manifest, ensure_ascii=True))
