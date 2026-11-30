import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm, mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { dirname, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const python = process.env.KNOWLEDGE_PYTHON || (process.platform === "win32" ? "python" : "python3");
const temporary = await mkdtemp(resolve(tmpdir(), "knowledge-d1-"));
const database = resolve(temporary, "示例 资料库.db");
const key = randomBytes(32).toString("hex");
const children = new Set();
async function freePort() {
  const server = createServer();
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  const port = server.address().port;
  await new Promise(done => server.close(done));
  return port;
}
async function stop(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  await new Promise(done => {
    const timer = setTimeout(() => { child.kill("SIGKILL"); }, 3000);
    child.once("exit", () => { clearTimeout(timer); done(); });
    child.kill("SIGTERM");
  });
}
function launch(executable, argv, env, cwd) {
  const child = spawn(executable, argv, { cwd, env, stdio: "ignore", shell: false });
  children.add(child);
  child.on("error", () => { /* 就绪检查会失败并进入 finally 清理。 */ });
  return child;
}
async function waitFor(url) {
  for (let i = 0; i < 80; i++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(500) });
      if (response.ok) return response;
      await response.body?.cancel();
    } catch { /* 等待本次启动的服务。 */ }
    await new Promise(done => setTimeout(done, 150));
  }
  throw new Error("service_readiness_failed");
}
try {
  const imported = spawnSync(python, ["-m", "knowledge", "import", "examples", "--database", database], { cwd: root, stdio: "ignore" });
  assert.equal(imported.status, 0, "import_failed_or_python_dependency_missing");
  const apiPort = await freePort(), webPort = await freePort();
  const env = { ...process.env, KNOWLEDGE_API_KEY: key, KNOWLEDGE_MANAGEMENT_ORIGIN: `http://127.0.0.1:${apiPort}` };
  for (const name of Object.keys(env)) if (name.startsWith("KNOWLEDGE_MUTATION")) delete env[name];
  const api = launch(python, ["-m", "knowledge", "serve", "--database", database, "--enable-management", "--port", String(apiPort)], env, root);
  await (await waitFor(`http://127.0.0.1:${apiPort}/health`)).text();
  const vite = launch(process.execPath, [resolve(root, "web/node_modules/vite/bin/vite.js"), "--host", "127.0.0.1", "--port", String(webPort), "--strictPort"], env, resolve(root, "web"));
  const statusUrl = `http://127.0.0.1:${webPort}/__workbench/status`;
  const readyText = await (await waitFor(statusUrl)).text();
  assert(!readyText.includes(key), "runtime_credential_leaked");
  const ready = JSON.parse(readyText);
  assert.equal(ready.state, "ready");
  assert.equal(ready.backendVersion, "0.1.0");
  const page = await (await waitFor(`http://127.0.0.1:${webPort}/`)).text();
  assert(page.includes('<div id="root">'));
  await stop(api);
  const disconnected = await (await fetch(statusUrl)).json();
  assert.equal(disconnected.state, "offline");
  await stop(vite);
  const result = { passed: true, backend: "knowledge-ykforward==0.1.0", checks: ["真实包导入中文与空格路径", "真实健康与认证管理读取", "工作台入口可加载", "停掉 Python 后代理报告 offline", "响应无运行时凭据", "测试进程已退出"], platform: process.platform, verifiedAt: new Date().toISOString() };
  await mkdir(resolve(root, "docs"), { recursive: true });
  await writeFile(resolve(root, "docs/d1-service-verification.json"), JSON.stringify(result, null, 2) + "\n");
  console.log(JSON.stringify(result));
} finally {
  await Promise.all([...children].map(stop));
  await rm(temporary, { recursive: true, force: true });
}
