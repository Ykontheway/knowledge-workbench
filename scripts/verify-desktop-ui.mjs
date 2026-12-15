import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, readFile, rm, writeFile, mkdir, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";
import { root } from "./runtime.mjs";
const require = createRequire(import.meta.url), electron = require("electron");
const data = await realpath(await mkdtemp(join(tmpdir(), "knowledge-desktop-")));
const env = { ...process.env, KNOWLEDGE_DESKTOP_TEST_DATA: data }, args = [resolve(root, "desktop/smoke.mjs")];
if (process.env.KNOWLEDGE_ELECTRON_TEST_NO_SANDBOX === "1") args.unshift("--no-sandbox");
function launch(command, argv) {
  const child = spawn(command, argv, { cwd: root, env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true }); child.output = ""; child.errors = "";
  child.stdout.setEncoding("utf8"); child.stderr.setEncoding("utf8");
  child.stdout.on("data", v => { child.output += v; if (process.env.KNOWLEDGE_DESKTOP_DEBUG) process.stdout.write(v); }); child.stderr.on("data", v => { child.errors = (child.errors + v).slice(-12000); if (process.env.KNOWLEDGE_DESKTOP_DEBUG) process.stderr.write(v); }); child.on("error", () => {}); child.once("close", () => { child.closed = true; }); return child;
}
async function wait(child, token) { for (let i = 0; i < 350; i++) { if (child.output.includes(token)) return; if (child.exitCode !== null || child.signalCode !== null) throw Error(child.output + child.errors); await new Promise(done => setTimeout(done, 200)); } throw Error("desktop_timeout " + child.errors); }
async function exited(child, drain = true) { for (let i = 0; i < 200; i++) { if (drain ? child.closed : child.exitCode !== null || child.signalCode !== null) return; await new Promise(done => setTimeout(done, 100)); } throw Error(`desktop_exit_timeout code=${child.exitCode} signal=${child.signalCode} ${child.output} ${child.errors}`); }
let ui, external;
try {
  ui = launch(electron, args); await wait(ui, "DESKTOP_SMOKE_READY");
  const second = launch(electron, args); await wait(second, "DESKTOP_SECOND_INSTANCE_REJECTED"); await exited(second, false); assert.equal(second.exitCode, 0);
  const facts = JSON.parse(await readFile(join(data, "checks.json"), "utf8"));
  const python = process.env.KNOWLEDGE_PYTHON || (process.platform === "win32" ? "python" : "python3");
  external = launch(python, [join(root, "scripts/probe-installed-mcp.py"), join(data, "client-config.json")]); await wait(external, "EXTERNAL_MCP_READY");
  await writeFile(join(data, "stop-ui"), "stop"); await exited(ui, false); assert.equal(ui.exitCode, 0);
  for (const port of [facts.apiPort, facts.webPort]) await assert.rejects(fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(500) }));
  if (process.platform !== "win32") assert.throws(() => process.kill(facts.pid, 0));
  external.stdin.write("continue\n"); await exited(external); assert.equal(external.exitCode, 0, external.errors);
  const probe = JSON.parse(external.output.trim().split("\n").at(-1)); assert.equal(probe.status, "passed");
  // A new external session uses the stable bootstrap with UI fully absent.
  const fresh = launch(python, [join(root, "scripts/probe-installed-mcp.py"), join(data, "client-config.json")]); external = fresh; await wait(fresh, "EXTERNAL_MCP_READY"); fresh.stdin.write("continue\n"); await exited(fresh); assert.equal(fresh.exitCode, 0, fresh.errors);
  const { version } = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
  const result = { schemaVersion: 1, status: "passed", version, platform: process.platform, architecture: process.arch, electron: "45.7.0", clientVerified: false, checks: [...facts.checks, "single_instance", "ui_exit_owned_ports_closed", ...(process.platform !== "win32" ? ["ui_exit_owned_pid_gone"] : []), ...probe.checks, "fresh_external_session_after_ui_exit"], checkedAt: new Date().toISOString() };
  await mkdir(join(root, "verification"), { recursive: true }); await writeFile(join(root, "verification/desktop-current.json"), JSON.stringify(result, null, 2) + "\n"); console.log(JSON.stringify(result));
} finally { if (ui?.exitCode === null) { await writeFile(join(data, "stop-ui"), "stop"); await exited(ui, false).catch(() => ui.kill()); } if (external?.exitCode === null) { external.kill(); await exited(external).catch(() => {}); } await rm(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
