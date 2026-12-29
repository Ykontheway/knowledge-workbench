import { spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { randomBytes } from "node:crypto";
import { mkdir, access } from "node:fs/promises";
import { dirname } from "node:path";
import { OwnedProcesses } from "../scripts/processes.mjs";
import { runtimeDiagnosis } from "../scripts/runtime.mjs";
import { createGateway } from "./gateway.js";

const pause = ms => new Promise(done => setTimeout(done, ms));
async function freePort() {
  const socket = createServer(); await new Promise((done, fail) => { socket.once("error", fail); socket.listen(0, "127.0.0.1", done); });
  const port = socket.address().port; await new Promise(done => socket.close(done)); return port;
}
export async function servicePorts(choose = freePort) {
  const apiPort = await choose();
  for (let attempt = 0; attempt < 16; attempt++) {
    const webPort = await choose();
    if (webPort !== apiPort) return { apiPort, webPort };
  }
  throw Error("service_ports_unavailable");
}
export class ServiceHost {
  state = "stopped"; error = null; operation = null; stoppingOperation = null; gateway = null; processes = null; child = null;
  keys = {}; webPort = 0; apiPort = 0; closing = false; importEnabled = false;
  events = [];
  record(code) { this.events.push({ at: new Date().toISOString(), code }); if (this.events.length > 100) this.events.shift(); }
  constructor({ command, cwd, database, examples, mcpConfig }) { Object.assign(this, { command, cwd, database, examples, mcpConfig }); }
  status() { return { schemaVersion: 1, state: this.state, error: this.error, importEnabled: this.importEnabled, independentMcp: !!this.mcpConfig }; }
  start(enableImport = false) {
    if (this.stoppingOperation) return this.stoppingOperation.then(() => this.start(enableImport));
    if (this.operation) return this.operation;
    if (this.state === "ready") return Promise.resolve(this.status());
    if (this.closing) return Promise.resolve(this.status());
    this.operation = this.launch(enableImport).finally(() => { this.operation = null; }); return this.operation;
  }
  async launch(enableImport) {
    this.record("service_start_requested");
    await this.cleanup(); this.state = "starting"; this.error = null; this.importEnabled = enableImport === true;
    try {
      const diagnosis = runtimeDiagnosis(this.command);
      if (!diagnosis.passed) throw Error("runtime_not_ready");
      try { await access(this.database); } catch {
        await mkdir(dirname(this.database), { recursive: true });
        const result = spawnSync(this.command.executable, [...this.command.prefix, "--import-source", this.examples, "--database", this.database], { cwd: this.cwd, encoding: "utf8", timeout: 60_000, windowsHide: true });
        if (result.status !== 0) throw Error("database_prepare_failed");
      }
      ({ apiPort: this.apiPort, webPort: this.webPort } = await servicePorts());
      this.keys = { read: randomBytes(32).toString("hex"), write: randomBytes(32).toString("hex"), gateway: randomBytes(32).toString("hex") }; this.gatewayKey = this.keys.gateway;
      const env = { ...process.env };
      for (const key of Object.keys(env)) if (key.startsWith("KNOWLEDGE_")) delete env[key];
      Object.assign(env, { KNOWLEDGE_API_KEY: this.keys.read, KNOWLEDGE_GATEWAY_KEY: this.gatewayKey, KNOWLEDGE_MANAGEMENT_ORIGIN: `http://127.0.0.1:${this.apiPort}`, KNOWLEDGE_WORKBENCH_ORIGIN: `http://127.0.0.1:${this.webPort}` });
      if (this.importEnabled) Object.assign(env, { KNOWLEDGE_IMPORT_ENABLED: "1", KNOWLEDGE_IMPORT_KEY: this.keys.write });
      if (this.mcpConfig) env.KNOWLEDGE_MCP_CONFIG = JSON.stringify(this.mcpConfig);
      this.processes = new OwnedProcesses();
      const child = this.processes.spawn(this.command.executable, [...this.command.prefix, "--serve", "--database", this.database, "--port", String(this.apiPort)], { cwd: this.cwd, env, stdio: "ignore" }); this.child = child;
      child.once("error", () => { this.state = "failed"; this.error = "service_start_failed"; this.record("service_start_failed"); });
      child.once("exit", () => { if (this.state !== "stopping" && !this.closing) { this.state = "failed"; this.error = "service_exited"; this.record("service_exited"); } });
      let ready = false;
      for (let i = 0; i < 100 && !this.closing && this.state === "starting"; i++) {
        try { const r = await fetch(`http://127.0.0.1:${this.apiPort}/v1/management/jobs?limit=1`, { headers: { Authorization: `Bearer ${this.keys.read}` }, redirect: "error", signal: AbortSignal.timeout(400) }); await r.body?.cancel(); if (r.ok) { ready = true; break; } } catch { /* Wait only for our process. */ }
        await pause(150);
      }
      if (!ready || this.closing) throw Error("service_not_ready");
      this.gateway = createGateway(env, this.webPort, diagnosis.report);
      await new Promise((done, fail) => { this.gateway.once("error", fail); this.gateway.listen(this.webPort, "127.0.0.1", done); });
      if (this.state !== "starting") throw Error("service_exited");
      this.state = "ready";
      this.record("service_ready");
    } catch (error) { await this.cleanup(); this.state = this.closing ? "stopped" : "failed"; this.error = ["runtime_not_ready", "database_prepare_failed", "service_exited"].includes(error.message) ? error.message : "service_not_ready"; }
    if (this.state === "failed") this.record(this.error);
    return this.status();
  }
  async cleanup() {
    if (this.gateway) { const server = this.gateway; this.gateway = null; server.closeAllConnections(); await new Promise(done => server.close(done)); }
    if (this.processes) { const processes = this.processes; this.processes = null; await processes.stop(); } this.child = null;
  }
  async stop(permanent = false) {
    if (permanent) this.closing = true;
    if (this.stoppingOperation) return this.stoppingOperation;
    this.stoppingOperation = this.finishStop().finally(() => { this.stoppingOperation = null; });
    return this.stoppingOperation;
  }
  async finishStop() {
    // Serialize start/stop; a canceled launch still cleans only its owned group.
    if (this.operation) { this.state = "stopping"; await this.operation; }
    this.state = "stopping"; await this.cleanup(); this.state = "stopped"; this.error = null; this.record("service_stopped"); return this.status();
  }
}
