import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { ServiceHost, servicePorts } from "./service.mjs";
import { RequestBridge } from "./bridge.mjs";
import { root, runtimeCommand } from "../scripts/runtime.mjs";
import { randomUUID } from "node:crypto";
test("服务端口去重并有界拒绝持续碰撞", async () => {
  const ports = [31001, 31001, 31002];
  assert.deepEqual(await servicePorts(async () => ports.shift()), { apiPort: 31001, webPort: 31002 });
  await assert.rejects(servicePorts(async () => 31001), /service_ports_unavailable/);
});
test("真实服务重复启动、导入权限、故障恢复与所属清理", { timeout: 100000 }, async () => {
  const directory = await mkdtemp(join(tmpdir(), "knowledge-service-"));
  const host = new ServiceHost({ command: runtimeCommand(), cwd: root, database: join(directory, "资料库.db"), examples: join(root, "examples") });
  const bridge = new RequestBridge(host);
  const call = path => bridge.request({ path, method: "GET", headers: {}, id: randomUUID() });
  try {
    const a = host.start(false), b = host.start(true); assert.equal(a, b); assert.equal((await a).state, "ready"); assert.equal(host.importEnabled, false);
    assert.notEqual(host.apiPort, host.webPort);
    const pid = host.child.pid; await host.start(); assert.equal(host.child.pid, pid);
    const unauthorized = await fetch(`http://127.0.0.1:${host.webPort}/__workbench/status`); assert.equal(unauthorized.status, 403); await unauthorized.body?.cancel();
    const result = await call("/__workbench/status"); assert.equal(result.status, 200); assert.equal(JSON.parse(new TextDecoder().decode(result.body)).state, "ready");
    const cap = JSON.parse(new TextDecoder().decode((await call("/v1/workbench/imports/capabilities")).body)); assert.equal(cap.enabled, false);
    host.child.kill("SIGKILL"); for (let i = 0; i < 50 && host.state !== "failed"; i++) await new Promise(done => setTimeout(done, 40)); assert.equal(host.state, "failed");
    assert.equal((await host.start(true)).state, "ready"); assert.notEqual(host.child.pid, pid); assert.equal(host.importEnabled, true);
    const port = host.apiPort; await host.stop(); assert.equal(host.state, "stopped"); await assert.rejects(fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(500) }));
  } finally { bridge.close(); await host.stop(true); await rm(directory, { recursive: true, force: true }); }
});
