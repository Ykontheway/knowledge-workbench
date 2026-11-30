import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const options = new Map();
for (let i = 0; i < args.length; i += 2) {
  const key = args[i], value = args[i + 1];
  if (!["--database", "--api-port", "--web-port"].includes(key) || !value || options.has(key)) {
    console.error("用法：pnpm dev:local [--database 已有数据库] [--api-port 8000] [--web-port 5173]");
    process.exit(2);
  }
  options.set(key, value);
}
const apiPort = Number(options.get("--api-port") ?? 8000);
const webPort = Number(options.get("--web-port") ?? 5173);
if (![apiPort, webPort].every(port => Number.isInteger(port) && port >= 1024 && port <= 65535) || apiPort === webPort) {
  console.error("请使用两个不同的 1024—65535 端口。"); process.exit(2);
}
const python = process.env.KNOWLEDGE_PYTHON || (process.platform === "win32" ? "python" : "python3");
const check = spawnSync(python, ["-c", "from knowledge import __version__; import fastapi, uvicorn; assert __version__ == '0.1.0'"], { cwd: root, stdio: "ignore" });
if (check.status !== 0) { console.error("缺少匹配的 Python 服务。请按 README 安装 requirements-local.txt，并设置 KNOWLEDGE_PYTHON。"); process.exit(1); }
const vite = resolve(root, "web/node_modules/vite/bin/vite.js");
if (!existsSync(vite)) { console.error("请先在 web/ 运行 pnpm install --frozen-lockfile。"); process.exit(1); }
const database = resolve(root, options.get("--database") ?? ".knowledge/workbench-demo.db");
if (!existsSync(database)) {
  if (options.has("--database")) { console.error("指定数据库不存在，请先导入资料。"); process.exit(1); }
  mkdirSync(dirname(database), { recursive: true });
  const imported = spawnSync(python, ["-m", "knowledge", "import", "examples", "--database", database], { cwd: root, stdio: "inherit" });
  if (imported.status !== 0) process.exit(1);
}
const env = { ...process.env, KNOWLEDGE_API_KEY: randomBytes(32).toString("hex"), KNOWLEDGE_MANAGEMENT_ORIGIN: `http://127.0.0.1:${apiPort}` };
for (const name of Object.keys(env)) if (name.startsWith("KNOWLEDGE_MUTATION")) delete env[name];
const children = new Set();
let closing = false;
function stop(code = 0) {
  if (closing) return;
  closing = true;
  for (const child of children) child.kill("SIGTERM");
  const force = setTimeout(() => { for (const child of children) child.kill("SIGKILL"); process.exit(code); }, 3000);
  if (children.size === 0) { clearTimeout(force); process.exit(code); }
  for (const child of children) child.once("exit", () => { if (children.size === 0) { clearTimeout(force); process.exit(code); } });
}
function launch(executable, argv, cwd) {
  const child = spawn(executable, argv, { cwd, env, stdio: "inherit", shell: false });
  children.add(child);
  child.once("error", () => { console.error("启动失败，请检查可执行文件与端口。"); stop(1); });
  child.once("exit", code => { children.delete(child); if (!closing) stop(code || 1); });
  return child;
}
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());
launch(python, ["-m", "knowledge", "serve", "--database", database, "--enable-management", "--port", String(apiPort)], root);
let ready = false;
for (let attempt = 0; attempt < 40 && !closing; attempt++) {
  try {
    const response = await fetch(`http://127.0.0.1:${apiPort}/v1/management/jobs?limit=1`, { signal: AbortSignal.timeout(400), headers: { authorization: `Bearer ${env.KNOWLEDGE_API_KEY}` }, redirect: "error" });
    if (response.ok) { await response.text(); ready = true; break; }
    await response.body?.cancel();
  } catch { /* 等待当前进程创建的服务就绪。 */ }
  await new Promise(done => setTimeout(done, 200));
}
if (!ready || closing) { console.error("服务未能就绪，请检查依赖、数据库和端口。"); stop(1); }
else {
  console.log(`本机工作台：http://127.0.0.1:${webPort}/#home`);
  launch(process.execPath, [vite, "--host", "127.0.0.1", "--port", String(webPort), "--strictPort"], resolve(root, "web"));
}
