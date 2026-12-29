import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, resolve } from "node:path";
import { OwnedProcesses } from "./processes.mjs";
import { root, runtimeCommand, runtimeDiagnosis } from "./runtime.mjs";

const args = process.argv.slice(2), options = new Map();
for (let i = 0; i < args.length; i += 2) {
  const key = args[i], value = args[i + 1];
  if (key === "--enable-import" && !options.has(key)) { options.set(key, "1"); i -= 1; continue; }
  if (!["--database", "--api-port", "--web-port"].includes(key) || !value || options.has(key)) {
    console.error("用法：pnpm dev:local [--enable-import] [--database 已有数据库] [--api-port 8000] [--web-port 5173]"); process.exit(2);
  }
  options.set(key, value);
}
const apiPort = Number(options.get("--api-port") ?? 8000), webPort = Number(options.get("--web-port") ?? 5173);
if (![apiPort, webPort].every(port => Number.isInteger(port) && port >= 1024 && port <= 65535) || apiPort === webPort) {
  console.error("请使用两个不同的 1024—65535 端口。"); process.exit(2);
}
for (const port of [apiPort, webPort]) {
  const server = createServer();
  try {
    await new Promise((done, fail) => { server.once("error", fail); server.listen(port, "127.0.0.1", done); });
    await new Promise(done => server.close(done));
  } catch { console.error("端口已被占用，请使用其他端口；现有服务保持运行。"); process.exit(1); }
}
const command = runtimeCommand(), diagnosis = runtimeDiagnosis(command);
if (!diagnosis.passed) {
  console.error("Python 运行时未就绪，请执行 pnpm diagnose 并按 README 修复依赖、版本或 FTS5。"); process.exit(1);
}
const vite = resolve(root, "web/node_modules/vite/bin/vite.js");
if (!existsSync(vite)) { console.error("请先在 web/ 运行 pnpm install --frozen-lockfile。"); process.exit(1); }
const database = resolve(root, options.get("--database") ?? ".knowledge/workbench-demo.db");
if (!existsSync(database)) {
  if (options.has("--database")) { console.error("指定数据库不存在，请先导入资料。"); process.exit(1); }
  mkdirSync(dirname(database), { recursive: true });
  const imported = spawnSync(command.executable, [...command.prefix, "--import-source", "examples", "--database", database], { cwd: root, stdio: "inherit", shell: false });
  if (imported.status !== 0) process.exit(1);
}
const env = { ...process.env, KNOWLEDGE_API_KEY: randomBytes(32).toString("hex"), KNOWLEDGE_MANAGEMENT_ORIGIN: `http://127.0.0.1:${apiPort}`, KNOWLEDGE_RUNTIME_REPORT: JSON.stringify(diagnosis.report) };
for (const name of Object.keys(env)) if (name.startsWith("KNOWLEDGE_MUTATION")) delete env[name];
for (const name of Object.keys(env)) if (name.startsWith("KNOWLEDGE_IMPORT") || name === "KNOWLEDGE_WORKBENCH_ORIGIN") delete env[name];
env.KNOWLEDGE_WORKBENCH_ORIGIN = `http://127.0.0.1:${webPort}`;
if (options.has("--enable-import")) Object.assign(env, {
  KNOWLEDGE_IMPORT_ENABLED: "1", KNOWLEDGE_IMPORT_KEY: randomBytes(32).toString("hex"),
  KNOWLEDGE_WORKBENCH_ORIGIN: `http://127.0.0.1:${webPort}`,
});
const processes = new OwnedProcesses();
let closing = false;
async function stop(code = 0) { if (closing) return; closing = true; await processes.stop(); process.exit(code); }
function launch(executable, argv, cwd) {
  const child = processes.spawn(executable, argv, { cwd, env, stdio: ["ignore", "inherit", "inherit"] });
  child.once("error", () => { console.error("启动失败，请检查可执行文件与端口。"); void stop(1); });
  child.once("exit", code => { if (!closing) void stop(code || 1); });
  return child;
}
process.on("SIGINT", () => void stop());
process.on("SIGTERM", () => void stop());
process.stdin.setEncoding("utf8");
let input = "";
process.stdin.on("data", chunk => { input = (input + chunk).slice(-128); if (input.includes("stop\n") || input.includes("stop\r\n")) void stop(); });
const api = launch(command.executable, [...command.prefix, "--serve", "--database", database, "--port", String(apiPort)], root);
let ready = false;
for (let attempt = 0; attempt < 80 && !closing && api.exitCode === null; attempt++) {
  try {
    const response = await fetch(`http://127.0.0.1:${apiPort}/v1/management/jobs?limit=1`, { signal: AbortSignal.timeout(400), headers: { authorization: `Bearer ${env.KNOWLEDGE_API_KEY}` }, redirect: "error" });
    if (response.ok) { await response.text(); ready = true; break; }
    await response.body?.cancel();
  } catch { /* 等待本次创建的服务就绪。 */ }
  await new Promise(done => setTimeout(done, 200));
}
if (!ready || closing) { console.error("服务未能就绪，请检查依赖、数据库和端口。"); void stop(1); }
else {
  console.log(`本机工作台：http://127.0.0.1:${webPort}/#connection`);
  launch(process.execPath, [vite, "--host", "127.0.0.1", "--port", String(webPort), "--strictPort"], resolve(root, "web"));
}
