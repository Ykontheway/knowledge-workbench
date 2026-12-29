import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile, writeFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ServiceHost } from "./service.mjs";
import { RequestBridge } from "./bridge.mjs";
import { Maintenance, runtimeOperation } from "./maintenance.mjs";
import { root, runtimeCommand } from "../scripts/runtime.mjs";
const version = "0.1.0-alpha.1";
test("维护操作等到 stdout 关闭，读取进程退出后到达的完整 JSON", { timeout: 10000 }, async () => {
  const descendant = "setTimeout(()=>process.stdout.write('\"ready\"}'),150)";
  const script = `process.stdout.write('{\"status\":',()=>{const child=require('node:child_process').spawn(process.execPath,['-e',${JSON.stringify(descendant)}],{stdio:['ignore',1,'ignore'],detached:true});child.unref();child.once('spawn',()=>process.exit(0));child.once('error',()=>process.exit(1))})`;
  assert.deepEqual(await runtimeOperation({ executable: process.execPath, prefix: ["-e", script] }, [], root), { status: "ready" });
});

test("恢复只使用已确认的受控副本，原路径替换不会改变恢复内容", async () => {
  const data = await mkdtemp(join(tmpdir(), "knowledge-confirmed-copy-")), archive = join(data, "source.knwb");
  const host = { state: "ready", importEnabled: true, database: join(data, "workbench.db"), stop: async () => { host.state = "stopped"; }, start: async () => { host.state = "ready"; } };
  const maintenance = new Maintenance({ host, bridge: { close() {} }, data, version, packaged: false });
  let snapshot;
  try {
    await writeFile(archive, "confirmed contents");
    maintenance.run = async args => {
      if (args[1] !== archive) {
        snapshot = args[1]; assert.equal(await readFile(snapshot, "utf8"), "confirmed contents");
        if (args[0] === "--inspect-backup") await writeFile(archive, "other valid backup contents");
        if (args[0] === "--restore-backup") return { status: "restored" };
      }
      return { counts: {} };
    };
    const selected = await maintenance.selectBackup({ showOpenDialog: async () => ({ canceled: false, filePaths: [archive] }) });
    assert.equal((await maintenance.restoreBackup(selected.token)).status, "restored");
    assert.notEqual(snapshot, archive); await assert.rejects(readFile(snapshot)); assert.equal(host.state, "ready");
    assert.equal(await readFile(archive, "utf8"), "other valid backup contents");
  } finally { await rm(data, { recursive: true, force: true }); }
});
test("真实维护：恢复确认、升级恢复点、凭据过滤与兼容性门禁", { timeout: 180000 }, async () => {
  const data = await mkdtemp(join(tmpdir(), "knowledge-maintenance-"));
  const host = new ServiceHost({ command: runtimeCommand(), cwd: root, database: join(data, "libraries/workbench.db"), examples: join(root, "examples") });
  const bridge = new RequestBridge(host), maintenance = new Maintenance({ host, bridge, data, version, packaged: false });
  const archive = join(data, "export.knwb"), diagnostics = join(data, "diagnostics.json");
  const save = filePath => ({ showSaveDialog: async () => ({ canceled: false, filePath }) });
  const open = filePath => ({ showOpenDialog: async () => ({ canceled: false, filePaths: [filePath] }) });
  try {
    await maintenance.prepareUpgrade(); assert.equal(maintenance.startupError, null);
    assert.equal((await host.start(true)).state, "ready");
    const info = maintenance.info(); assert.equal(info.version, version); assert.equal(info.runtime.checks.fts5, "ready");
    const exported = await maintenance.exportBackup(save(archive)); assert(exported.report.counts.documents > 0); assert.equal(host.state, "ready"); assert(host.importEnabled);
    const candidate = await maintenance.selectBackup(open(archive)); assert(candidate.token); assert.equal(host.state, "ready");
    const restored = await maintenance.restoreBackup(candidate.token); assert.equal(restored.status, "restored"); assert.equal(host.state, "ready");
    await assert.rejects(maintenance.restoreBackup(candidate.token));
    const bad = join(data, "bad.knwb"); await writeFile(bad, "invalid archive"); const pid = host.child.pid;
    await assert.rejects(maintenance.selectBackup(open(bad))); assert.equal(host.child.pid, pid); assert.equal(host.state, "ready");
    const changed = await maintenance.selectBackup(open(archive)); await writeFile(archive, "replaced archive"); await assert.rejects(maintenance.restoreBackup(changed.token)); assert.equal(host.child.pid, pid);
    await maintenance.diagnostics(save(diagnostics)); const text = await readFile(diagnostics, "utf8");
    for (const credential of Object.values(host.keys)) assert(!text.includes(credential)); assert(!text.includes(host.database)); assert(!text.includes(data)); assert(text.includes("service_ready"));
    await host.stop();
    await writeFile(join(data, "workbench-version.json"), JSON.stringify({ schemaVersion: 1, coreVersion: "0.1.0", dataFormat: 1, version: "0.1.0-d21" }));
    const upgrade = new Maintenance({ host, bridge, data, version, packaged: false }); await upgrade.prepareUpgrade(); assert.equal(upgrade.startupError, null); assert(upgrade.upgradeBackup); assert((await readdir(join(data, "backups"))).some(name => name.endsWith(".knwb")));
    await writeFile(join(data, "workbench-version.json"), JSON.stringify({ schemaVersion: 1, coreVersion: "0.1.0", dataFormat: 2, version }));
    const incompatible = new Maintenance({ host, bridge, data, version, packaged: false }); await incompatible.prepareUpgrade(); assert.equal(incompatible.startupError, "upgrade_data_check_failed"); assert.equal(host.state, "stopped");
    await writeFile(join(data, "workbench-version.json"), JSON.stringify({ schemaVersion: 1, coreVersion: "0.1.0", dataFormat: 1, version: "0.1.0-alpha.2" }));
    const downgrade = new Maintenance({ host, bridge, data, version, packaged: false }); await downgrade.prepareUpgrade(); assert.equal(downgrade.startupError, "upgrade_data_check_failed");
  } finally { bridge.close(); await host.stop(true); await rm(data, { recursive: true, force: true }); }
});
