import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { root } from "./runtime.mjs";
const python = process.env.KNOWLEDGE_PYTHON || (process.platform === "win32" ? "python" : "python3");
const result = spawnSync(python, ["-m", "PyInstaller", "--noconfirm", "--clean", "--onedir", "--noupx", "--name", "knowledge-runtime",
  "--distpath", resolve(root, ".runtime/dist"), "--workpath", resolve(root, ".runtime/build"), "--specpath", resolve(root, ".runtime"),
  "--collect-all", "knowledge", "--collect-all", "mcp", "--copy-metadata", "mcp", "--collect-all", "uvicorn", "--hidden-import", "backports.tarfile", "--copy-metadata", "knowledge-ykforward", resolve(root, "runtime/entry.py")],
  { cwd: root, stdio: "inherit", shell: false, windowsHide: true });
process.exitCode = result.status ?? 1;
