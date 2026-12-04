// @vitest-environment node
import { createServer, request, type Server, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, it, expect, afterEach } from "vitest";
import { searchMiddleware } from "./search-proxy";
import { sampleSearch } from "../src/search/sample";

const servers: Server[] = [], seen: { headers: IncomingHttpHeaders; path?: string; body: string }[] = [];
const packet = () => ({ ...sampleSearch("健康检查"), library: { ...sampleSearch("健康检查").library, id: "a".repeat(64), mode: "live", databasePath: "中文 资料库.db" } });
const port = (server: Server) => (server.address() as AddressInfo).port;
async function listen(server: Server) { servers.push(server); await new Promise<void>(done => server.listen(0, "127.0.0.1", done)); return server; }
async function setup(status = 200, content = JSON.stringify(packet())) {
  const upstream = await listen(createServer((req, res) => { let body = ""; req.on("data", bytes => body += bytes); req.on("end", () => {
    seen.push({ headers: req.headers, path: req.url, body }); res.writeHead(status, { "Content-Type": "application/json", "Set-Cookie": "private=yes" }); res.end(content);
  }); }));
  const web = createServer(); const middleware = searchMiddleware({ hostname: "127.0.0.1", port: port(upstream), apiKey: "read-secret" }, () => port(web));
  web.on("request", (req, res) => middleware(req, res, () => res.end("static"))); return listen(web);
}
async function call(server: Server, body = '{"query":"健康检查"}', extra: IncomingHttpHeaders = {}, path = "/v1/workbench/search", method = "POST") {
  const headers: IncomingHttpHeaders = { origin: `http://127.0.0.1:${port(server)}`, "content-type": "application/json", "x-knowledge-intent": "knowledge-search", "x-knowledge-library": "a".repeat(64), ...extra };
  return new Promise<{ status: number; text: string; headers: IncomingHttpHeaders }>((done, fail) => {
    const req = request({ hostname: "127.0.0.1", port: port(server), path, method, headers }, res => { let text = ""; res.on("data", b => text += b); res.on("end", () => done({ status: res.statusCode!, text, headers: res.headers })); });
    req.on("error", fail); req.end(body);
  });
}
afterEach(async () => { seen.length = 0; for (const server of servers.splice(0)) { server.closeAllConnections(); await new Promise<void>(done => server.close(() => done())); } });
describe("D6 检索代理", () => {
  it("转发固定查询接口，仅注入只读凭据，不转发 cookie 或响应 cookie", async () => {
    const web = await setup(); const response = await call(web, undefined, { cookie: "private=yes", authorization: "attacker" });
    expect(response.status).toBe(200); expect(seen[0]?.path).toBe("/v1/workbench/search");
    expect(seen[0]?.headers.authorization).toBe("Bearer read-secret"); expect(seen[0]?.headers.cookie).toBeUndefined();
    expect(response.headers["set-cookie"]).toBeUndefined(); expect(response.headers["cache-control"]).toBe("no-store");
  });
  it("跨来源、任意参数、错意图或库标识在转发前阻断", async () => {
    const web = await setup();
    expect((await call(web, undefined, { origin: "https://other.example" })).status).toBe(403);
    expect((await call(web, undefined, {}, "/v1/workbench/search?database=x")).status).toBe(400);
    expect((await call(web, undefined, { "x-knowledge-library": "bad" })).status).toBe(400);
    expect((await call(web, undefined, { "x-knowledge-intent": "wrong" })).status).toBe(400);
    expect((await call(web, "", {}, "/v1/workbench/search", "GET")).status).toBe(405);
    expect(seen).toHaveLength(0);
  });
  it("无效或超长 JSON 不转发", async () => {
    const web = await setup();
    for (const body of ['{"query":""}', '{"query":"x","include_stale":true}', '{"query":1}', '{bad', JSON.stringify({ query: "a".repeat(2001) })]) expect((await call(web, body)).status).toBe(400);
    expect((await call(web, "x".repeat(8193))).status).toBe(413); expect(seen).toHaveLength(0);
  });
  it("失败响应不伪装空命中，不透传服务错误详情", async () => {
    const web = await setup(503, '{"private":"read-secret"}'); const result = await call(web);
    expect(result.status).toBe(503); expect(result.text).not.toContain("read-secret"); expect(result.text).not.toContain("hits");
  });
  it("绑定错误、stale 或泄露凭据的成功响应被拒绝", async () => {
    for (const value of [{ ...packet(), query: "other" }, { ...packet(), scope: "all" }, { ...packet(), hits: [{ ...packet().hits[0]!, status: "stale" }] }, { ...packet(), leak: "read-secret" }]) {
      const web = await setup(200, JSON.stringify(value)); expect((await call(web)).status).toBe(502);
    }
  });
  it("超量响应被拒绝，保持响应大小边界", async () => {
    const web = await setup(200, JSON.stringify({ ...packet(), padding: "x".repeat(65536) }));
    expect((await call(web)).status).toBe(502);
  });
});
