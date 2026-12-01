import { spawn, spawnSync } from "node:child_process";
import { join } from "node:path";

export class OwnedProcesses {
  children = new Set();
  spawn(executable, args, options = {}) {
    const child = spawn(executable, args, { ...options, shell: false, detached: process.platform !== "win32", windowsHide: true });
    this.children.add(child);
    return child;
  }
  async stop() {
    const children = [...this.children];
    for (const child of children) {
      if (!child.pid) continue;
      if (process.platform === "win32") {
        // 只针对本启动器创建的 PID 及其树；不按进程名清理。
        if (child.exitCode === null && child.signalCode === null) {
          const taskkill = join(process.env.SystemRoot || "C:\\Windows", "System32", "taskkill.exe");
          spawnSync(taskkill, ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true, timeout: 5000 });
        }
      } else {
        try { process.kill(-child.pid, "SIGTERM"); } catch { /* 所属进程组已退出。 */ }
      }
    }
    await Promise.all(children.map(child => new Promise(done => {
      if (child.exitCode !== null || child.signalCode !== null || !child.pid) { done(); return; }
      const force = setTimeout(() => {
        try { process.platform === "win32" ? child.kill("SIGKILL") : process.kill(-child.pid, "SIGKILL"); } catch { /* 已退出。 */ }
      }, 3000);
      child.once("exit", () => { clearTimeout(force); done(); });
      child.once("error", () => { clearTimeout(force); done(); });
    })));
    this.children.clear();
  }
}
