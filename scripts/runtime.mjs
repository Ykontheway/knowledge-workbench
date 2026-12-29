import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export function runtimeCommand() {
  if (process.env.KNOWLEDGE_RUNTIME) return { executable: resolve(process.env.KNOWLEDGE_RUNTIME), prefix: [] };
  return { executable: process.env.KNOWLEDGE_PYTHON || (process.platform === "win32" ? "python" : "python3"), prefix: [resolve(root, "runtime/entry.py")] };
}
export function runtimeDiagnosis(command = runtimeCommand()) {
  const result = spawnSync(command.executable, [...command.prefix, "--diagnose"], { cwd: root, encoding: "utf8", timeout: 20000, maxBuffer: 16384, windowsHide: true });
  try {
    const report = JSON.parse(result.stdout);
    if (report.schemaVersion !== 1 || !["ready", "blocked"].includes(report.status)) throw new Error();
    return { report, passed: result.status === 0 && report.status === "ready" };
  } catch { return { report: null, passed: false }; }
}
