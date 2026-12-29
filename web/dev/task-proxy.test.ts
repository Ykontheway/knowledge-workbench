// @vitest-environment node
import { createServer, request, type Server, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, it, expect } from "vitest";
import { importConfig } from "./import-proxy";
import { allowedTaskPath, taskMiddleware } from "./task-proxy";
const servers: Server[] = [], seen: { headers: IncomingHttpHeaders; body: string }[] = [];
const port = (s: Server) => (s.address() as AddressInfo).port;
async function listen(s: Server) { servers.push(s); await new Promise<void>(done => s.listen(0, "127.0.0.1", done)); return s; }
async function setup(enabled = true, result = '{"schemaVersion":1}') {
  const upstream = await listen(createServer((req, res) => { let body = ""; req.on("data", b => body += b); req.on("end", () => { seen.push({ headers: req.headers, body }); res.writeHead(200, { "Content-Type": "application/json", "Set-Cookie": "secret=yes" }); res.end(result); }); }));
  const web = createServer(); const config = importConfig({ KNOWLEDGE_MANAGEMENT_ORIGIN: `http://127.0.0.1:${port(upstream)}`, KNOWLEDGE_API_KEY: "read-secret", KNOWLEDGE_IMPORT_ENABLED: enabled ? "1" : "0", KNOWLEDGE_IMPORT_KEY: "write-secret" });
  const middleware = taskMiddleware(config, () => port(web)); web.on("request", (req, res) => middleware(req, res, () => res.end("static"))); return listen(web);
}
const id = "01300000-0000-4000-8000-000000000001", path = `/v1/workbench/tasks/${id}?revision=0`;
async function call(s: Server, target = path, method = "POST", body = '{"title":"中文 😀","body":"文本","state":"todo"}', extra: IncomingHttpHeaders = {}) {
  const headers: IncomingHttpHeaders = { origin: `http://127.0.0.1:${port(s)}`, ...(method === "POST" ? { "content-type": "application/json", "x-knowledge-intent": "task-save", "x-knowledge-library": "a".repeat(64) } : {}), ...extra };
  return new Promise<{ status: number; text: string; headers: IncomingHttpHeaders }>((done, reject) => { const req = request({ hostname: "127.0.0.1", port: port(s), path: target, method, headers }, res => { let text = ""; res.on("data", b => text += b); res.on("end", () => done({ status: res.statusCode!, text, headers: res.headers })); }); req.on("error", reject); req.end(body); });
}
afterEach(async () => { seen.length = 0; for (const s of servers.splice(0)) { s.closeAllConnections(); await new Promise<void>(done => s.close(() => done())); } });
it("仅注入服务凭据，保留 Unicode 正文和同源绑定，不转发 cookie", async () => {
  const web = await setup(); const value = await call(web); expect(value.status).toBe(200); expect(seen[0]!.headers.authorization).toBe("Bearer write-secret"); expect(seen[0]!.body).toContain("中文 😀"); expect(value.headers["set-cookie"]).toBeUndefined(); expect(value.headers["cache-control"]).toBe("no-store");
  expect((await call(web, "/v1/workbench/tasks?offset=0", "GET", "")).status).toBe(200); expect(seen[1]!.headers.authorization).toBe("Bearer read-secret");
});
it("只读、错来源、错误 intent、未知参数、超限正文和非空索引请求全部拒绝", async () => {
  const disabled = await setup(false); expect((await call(disabled)).status).toBe(403);
  const web = await setup(); expect((await call(web, path, "POST", "{}", { origin: "https://evil.example" })).status).toBe(403);
  expect((await call(web, path, "POST", "{}", { "x-knowledge-intent": "single-file-import" })).status).toBe(400);
  expect((await call(web, path + "&database=x")).status).toBe(400);
  expect((await call(web, path, "POST", "a".repeat(65537))).status).toBe(413);
  expect((await call(web, `/v1/workbench/tasks/${id}/index?revision=1`, "POST", "{}")).status).toBe(400);
  expect(seen).toHaveLength(0);
});
it("白名单限定方法、UUID、分页和版本，拒绝路径变形和重复参数", () => {
  for (const raw of [path, `/v1/workbench/tasks/${id}/index?revision=1`]) expect(allowedTaskPath(raw, "POST")).toBe(true);
  for (const raw of ["/v1/workbench/tasks", "/v1/workbench/tasks/capabilities", `/v1/workbench/tasks/${id}`, "/v1/workbench/tasks?offset=100000"]) expect(allowedTaskPath(raw, "GET")).toBe(true);
  for (const raw of [path + "&revision=0", path.replace("revision=0", "revision=01"), path.replace(id, ".."), path.replace("revision=0", "revision=1000001"), path + "#x"]) expect(allowedTaskPath(raw, "POST")).toBe(false);
  expect(allowedTaskPath(path, "DELETE")).toBe(false);
});
it("上游意外泄露凭据的响应被拒绝", async () => { const web = await setup(true, '{"title":"write-secret"}'); const result = await call(web); expect(result.status).toBe(502); expect(result.text).not.toContain("write-secret"); });
