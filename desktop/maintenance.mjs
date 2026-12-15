import { spawn } from "node:child_process";
import { randomUUID, createHash } from "node:crypto";
import { readFile, writeFile, mkdir, rename, stat, mkdtemp, copyFile, chmod, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { runtimeDiagnosis } from "../scripts/runtime.mjs";

export function runtimeOperation(command, args, cwd) {
  return new Promise((resolve, reject) => {
    const env = { ...process.env }; for (const key of Object.keys(env)) if (key.startsWith("KNOWLEDGE_")) delete env[key];
    env.PYTHONUTF8 = "1";
    const child = spawn(command.executable, [...command.prefix, ...args], { cwd, env, stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
    let output = "", finished = false;
    const fail = () => { if (finished) return; finished = true; clearTimeout(timer); child.kill(); reject(Error("maintenance_failed")); };
    const timer = setTimeout(fail, 120_000);
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", data => { output += data; if (output.length > 64 * 1024) fail(); });
    child.once("error", fail); child.once("close", code => {
      if (finished) return; finished = true; clearTimeout(timer);
      try { const report = JSON.parse(output); if (code !== 0 || report.error) throw Error(); resolve(report); } catch { reject(Error("maintenance_failed")); }
    });
  });
}
async function atomic(path, value) { const tmp = `${path}-${randomUUID()}.tmp`; await writeFile(tmp, JSON.stringify(value), { mode: 0o600 }); await rename(tmp, path); }
async function hashFile(path) { const info = await stat(path); if (info.size > 1024 ** 3) throw Error(); const hash = createHash("sha256"); const { createReadStream } = await import("node:fs"); for await (const chunk of createReadStream(path)) hash.update(chunk); return hash.digest("hex"); }

export class Maintenance {
  busy = false; token = null; startupError = null; upgradeBackup = false;
  constructor({ host, bridge, data, version, packaged }) { Object.assign(this, { host, bridge, data, version, packaged }); }
  run(args) { return runtimeOperation(this.host.command, args, this.host.cwd); }
  async exclusive(action) { if (this.busy) throw Error("maintenance_busy"); this.busy = true; try { return await action(); } finally { this.busy = false; } }
  async paused(action) {
    return this.exclusive(async () => { const restart = this.host.state === "ready", write = this.host.importEnabled; this.bridge.close(); await this.host.stop(); try { return await action(); } finally { if (restart && !this.startupError) await this.host.start(write); } });
  }
  async prepareUpgrade() {
    try {
      await mkdir(this.data, { recursive: true });
      const marker = join(this.data, "workbench-version.json"), hasData = existsSync(this.host.database);
      let previous;
      if (existsSync(marker)) {
        previous = JSON.parse(await readFile(marker, "utf8"));
        if (previous.schemaVersion !== 1 || previous.coreVersion !== "0.1.0" || previous.dataFormat !== 1 || !/^0\.1\.0-(d\d+|alpha\.\d+)$/.test(previous.version)) throw Error();
        const rank = value => value.includes("-alpha.") ? 10000 + Number(value.split(".").at(-1)) : Number(value.split("-d")[1]);
        if (rank(previous.version) > rank(this.version)) throw Error("downgrade_unsupported");
      }
      if (hasData) {
        await this.run(["--recover-backup", "--database", this.host.database]);
        if (previous?.version !== this.version) {
          await mkdir(join(this.data, "backups"), { recursive: true });
          await this.run(["--backup", join(this.data, "backups", `before-${this.version}-${Date.now()}.knwb`), "--database", this.host.database]); this.upgradeBackup = true;
        }
      }
      await atomic(marker, { schemaVersion: 1, coreVersion: "0.1.0", dataFormat: 1, version: this.version });
    } catch { this.startupError = "upgrade_data_check_failed"; }
  }
  info() {
    const diagnosis = runtimeDiagnosis(this.host.command);
    return { schemaVersion: 1, version: this.version, coreVersion: "0.1.0", platform: process.platform, architecture: process.arch, packaged: this.packaged, dataFormat: 1, startupError: this.startupError, upgradeBackup: this.upgradeBackup, runtime: diagnosis.report };
  }
  async exportBackup(dialog, window) {
    const result = await dialog.showSaveDialog(window, { title: "导出资料库备份", defaultPath: `knowledge-${new Date().toISOString().slice(0, 10)}.knwb`, filters: [{ name: "Knowledge 备份", extensions: ["knwb"] }] });
    if (result.canceled || !result.filePath) return { canceled: true };
    return this.paused(async () => ({ canceled: false, report: await this.run(["--backup", result.filePath, "--database", this.host.database]) }));
  }
  async selectBackup(dialog, window) {
    this.token = null;
    const result = await dialog.showOpenDialog(window, { title: "校验待恢复备份", properties: ["openFile"], filters: [{ name: "Knowledge 备份", extensions: ["knwb"] }] });
    if (result.canceled || result.filePaths.length !== 1) return { canceled: true };
    return this.exclusive(async () => {
      const path = result.filePaths[0], hash = await hashFile(path), report = await this.run(["--inspect-backup", path]);
      if (await hashFile(path) !== hash) throw Error();
      this.token = { id: randomUUID(), path, hash, expires: Date.now() + 5 * 60_000 };
      return { canceled: false, token: this.token.id, report };
    });
  }
  async restoreBackup(token) {
    const candidate = this.token; this.token = null;
    if (!candidate || token !== candidate.id || Date.now() > candidate.expires) throw Error();
    const directory = await mkdtemp(join(tmpdir(), "knowledge-restore-")), snapshot = join(directory, "candidate.knwb");
    try {
      // All subsequent opens use this private, hash-checked copy, never the mutable selection.
      await copyFile(candidate.path, snapshot); await chmod(snapshot, 0o600);
      if (await hashFile(snapshot) !== candidate.hash) throw Error("backup_candidate_changed");
      await this.run(["--inspect-backup", snapshot]);
      return await this.paused(async () => {
        try { return await this.run(["--restore-backup", snapshot, "--database", this.host.database]); }
        catch (error) { try { await this.run(["--recover-backup", "--database", this.host.database]); } catch { this.startupError = "backup_recovery_failed"; } throw error; }
      });
    } finally { await rm(directory, { recursive: true, force: true }); }
  }
  async diagnostics(dialog, window) {
    const result = await dialog.showSaveDialog(window, { title: "导出诊断报告", defaultPath: "knowledge-diagnostics.json", filters: [{ name: "JSON", extensions: ["json"] }] });
    if (result.canceled || !result.filePath) return { canceled: true };
    // Strict allowlist: never dump environment, command arguments, raw logs or document text.
    const info = this.info(), status = this.host.status();
    const report = { schemaVersion: 1, checkedAt: new Date().toISOString(), version: info.version, coreVersion: info.coreVersion, platform: info.platform, architecture: info.architecture, packaged: info.packaged, startupError: info.startupError, upgradeBackup: info.upgradeBackup, runtime: info.runtime, service: status, events: this.host.events.slice(-100), clientVerified: false };
    await atomic(result.filePath, report); return { canceled: false };
  }
}
