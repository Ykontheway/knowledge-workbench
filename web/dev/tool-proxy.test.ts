// @vitest-environment node
import { createServer, request, type Server, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, it, expect } from "vitest";
import { importConfig } from "./import-proxy";
import { allowedToolPath, toolMiddleware } from "./tool-proxy";
const servers: Server[] = [], seen: { headers: IncomingHttpHeaders; body: string }[] = [];
const port = (s: Server) => (s.address() as AddressInfo).port;
async function listen(s: Server) { servers.push(s); await new Promise<void>(done => s.listen(0, "127.0.0.1", done)); return s; }
async function setup(result = '{"schemaVersion":1}') {
  const upstream = await listen(createServer((req, res) => { let body = ""; req.on("data", b => body += b); req.on("end", () => { seen.push({ headers: req.headers, body }); res.writeHead(200, { "Content-Type": "application/json", "Set-Cookie": "secret=yes" }); res.end(result); }); }));
  const web = createServer(), config = importConfig({ KNOWLEDGE_MANAGEMENT_ORIGIN: `http://127.0.0.1:${port(upstream)}`, KNOWLEDGE_API_KEY: "read-secret", KNOWLEDGE_IMPORT_ENABLED: "0", KNOWLEDGE_IMPORT_KEY: "write-secret" });
  const middleware = toolMiddleware(config, () => port(web)); web.on("request", (req, res) => middleware(req, res, () => res.end("static"))); return listen(web);
}
async function call(s: Server, target = "/v1/workbench/tools/diagnose", method = "POST", body = '{"query":"中文"}', extra: IncomingHttpHeaders = {}) {
  const headers: IncomingHttpHeaders = { origin: `http://127.0.0.1:${port(s)}`, ...(method === "POST" ? { "content-type": "application/json", "x-knowledge-intent": "mcp-diagnose", "x-knowledge-library": "a".repeat(64) } : {}), ...extra };
  return new Promise<{ status: number; text: string; headers: IncomingHttpHeaders }>((done, reject) => { const req = request({ hostname: "127.0.0.1", port: port(s), path: target, method, headers }, res => { let text = ""; res.on("data", b => text += b); res.on("end", () => done({ status: res.statusCode!, text, headers: res.headers })); }); req.on("error", reject); req.end(body); });
}
afterEach(async () => { seen.length = 0; for (const s of servers.splice(0)) { s.closeAllConnections(); await new Promise<void>(done => s.close(() => done())); } });
it("默认只读宿主诊断注入读凭据且不转发 cookie", async () => {
  const web = await setup(); const result = await call(web); expect(result.status).toBe(200); expect(seen[0]!.headers.authorization).toBe("Bearer read-secret"); expect(seen[0]!.body).toContain("中文"); expect(result.headers["set-cookie"]).toBeUndefined();
  expect((await call(web, "/v1/workbench/tools/config", "GET", "")).status).toBe(200);
});
it("拒绝跨来源、命令路径参数、超限正文和泄露凭据响应", async () => {
  const web = await setup(); expect((await call(web, undefined, "POST", "{}", { origin: "https://evil.example" })).status).toBe(403);
  expect((await call(web, "/v1/workbench/tools/config?database=other", "GET", "")).status).toBe(400);
  expect((await call(web, undefined, "POST", "x".repeat(4097))).status).toBe(413); expect(seen).toHaveLength(0);
  const leaking = await setup('{"error":"read-secret"}'); expect((await call(leaking)).status).toBe(502);
});
it("只允许精确配置、检测与诊断路径", () => {
  expect(allowedToolPath("/v1/workbench/tools/config", "GET")).toBe(true); expect(allowedToolPath("/v1/workbench/tools/diagnose", "POST")).toBe(true);
  for (const path of ["/v1/workbench/tools/diagnose/", "/v1/workbench/tools/../config", "/v1/workbench/tools/diagnose?command=private"]) expect(allowedToolPath(path, "POST")).toBe(false);
});
