import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { OwnedProcesses } from "./processes.mjs";
import { root, runtimeCommand, runtimeDiagnosis } from "./runtime.mjs";

const temporary = await mkdtemp(resolve(tmpdir(), "knowledge-d2-"));
const processes = new OwnedProcesses();
const originalPath = process.env.PATH;
if (process.env.KNOWLEDGE_RUNTIME) process.env.PATH = resolve(temporary, "no-system-python");
const sleep = ms => new Promise(done => setTimeout(done, ms));
async function freePort() {
  const server = createServer();
  await new Promise((done, fail) => { server.once("error", fail); server.listen(0, "127.0.0.1", done); });
  const port = server.address().port;
  await new Promise(done => server.close(done));
  return port;
}
async function closed(port) {
  try { const response = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(500) }); await response.body?.cancel(); return false; }
  catch { return true; }
}
async function ready(url, child) {
  for (let i = 0; i < 140; i++) {
    assert(child.exitCode === null && child.signalCode === null, "launcher_exited_before_ready");
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1000) });
      if (response.ok) { const value = await response.json(); if (value.state === "ready") return value; }
      else await response.body?.cancel();
    } catch { /* 等待本次启动的服务与前端。 */ }
    await sleep(200);
  }
  throw new Error("launcher_readiness_timeout");
}
async function requestStop(child) {
  const exited = new Promise(done => child.once("exit", done));
  child.stdin.write("stop\n");
  let timeout;
  try { await Promise.race([exited, new Promise((_, fail) => { timeout = setTimeout(() => fail(new Error("launcher_cleanup_timeout")), 12000); })]); }
  finally { clearTimeout(timeout); }
  assert.equal(child.exitCode, 0, "launcher_nonzero_exit");
  processes.children.delete(child);
}
try {
  const command = runtimeCommand(), diagnostic = runtimeDiagnosis(command);
  assert(diagnostic.passed, "runtime_diagnosis_failed");
  assert.equal(diagnostic.report.checks.fts5, "ready");
  if (process.env.KNOWLEDGE_RUNTIME) assert.equal(diagnostic.report.frozen, true, "runtime_not_frozen");
  const source = resolve(temporary, "中文 样例"), database = resolve(temporary, "中文 资料库.db");
  await mkdir(source);
  await writeFile(resolve(source, "任务 说明.md"), "# Knowledge\nknowledge runtime platform verification 中文内容。\n");
  const imported = spawnSync(command.executable, [...command.prefix, "--import-source", source, "--database", database], { cwd: root, encoding: "utf8", timeout: 30000 });
  assert.equal(imported.status, 0, "runtime_import_failed");
  assert.equal(JSON.parse(imported.stdout).imported, 1);
  const apiPort = await freePort(), webPort = await freePort();
  const args = [resolve(root, "scripts/dev-local.mjs"), "--database", database, "--api-port", String(apiPort), "--web-port", String(webPort)];
  const launcher = processes.spawn(process.execPath, args, { cwd: root, env: process.env, stdio: ["pipe", "ignore", "inherit"] });
  launcher.once("error", () => {});
  const url = `http://127.0.0.1:${webPort}/__workbench/status`;
  const status = await ready(url, launcher);
  assert.equal(status.capabilities.managementRead, "available");
  assert.equal(status.capabilities.lexicalContext, "available");
  assert.equal(status.runtime.checks.fts5, "ready");
  assert.equal(status.runtime.frozen, !!process.env.KNOWLEDGE_RUNTIME);
  assert(!/Bearer|KNOWLEDGE_API_KEY/.test(JSON.stringify(status)), "diagnostic_credential_leak");
  const duplicate = spawnSync(process.execPath, args, { cwd: root, env: process.env, stdio: "ignore", timeout: 15000 });
  assert.equal(duplicate.status, 1, "duplicate_launcher_was_not_rejected");
  assert.equal((await (await fetch(url)).json()).state, "ready", "duplicate_launcher_interrupted_owned_service");
  await requestStop(launcher);
  assert(await closed(apiPort) && await closed(webPort), "launcher_ports_still_open");
  const restarted = processes.spawn(process.execPath, args, { cwd: root, env: process.env, stdio: ["pipe", "ignore", "inherit"] });
  restarted.once("error", () => {});
  await ready(url, restarted);
  await requestStop(restarted);
  assert(await closed(apiPort) && await closed(webPort), "restart_ports_still_open");
  const result = { passed: true, platform: process.platform, architecture: process.arch, node: process.version, runtime: diagnostic.report,
    isolatedPath: !!process.env.KNOWLEDGE_RUNTIME,
    checks: ["FTS5 建表写入与匹配", "中文和空格路径真实导入", "真实健康与管理读取", "零预算 lexical 上下文检索", "重复启动拒绝且原服务保留", "启动器正常停止", "原端口再次启动并停止", "停止后 API 与 Web 端口关闭"], verifiedAt: new Date().toISOString() };
  const name = `d2-${process.platform}-${process.arch}-${diagnostic.report.frozen ? "frozen" : "python"}.json`;
  await mkdir(resolve(root, "verification"), { recursive: true });
  await writeFile(resolve(root, "verification", name), JSON.stringify(result, null, 2) + "\n");
  console.log(JSON.stringify(result));
} finally {
  await processes.stop();
  if (originalPath === undefined) delete process.env.PATH; else process.env.PATH = originalPath;
  await rm(temporary, { recursive: true, force: true });
}
