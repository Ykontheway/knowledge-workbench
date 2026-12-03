// @vitest-environment node
import { createServer, request, type Server, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, it, expect } from "vitest";
import { allowedImportPath, importConfig, importMiddleware } from "./import-proxy";
import { MAX_IMPORT_BYTES } from "../src/imports/contracts";

const servers: Server[] = [], seen: { headers: IncomingHttpHeaders; body: string }[] = [];
const port = (s: Server) => (s.address() as AddressInfo).port;
async function listen(s: Server) { servers.push(s); await new Promise<void>(done => s.listen(0, "127.0.0.1", done)); return s; }
async function setup(enabled = true, status = 200, responseBody = '{"status":"completed"}') {
  const upstream = await listen(createServer((req, res) => { let body = ""; req.on("data", chunk => body += chunk); req.on("end", () => {
    seen.push({ headers: req.headers, body }); res.writeHead(status, { "Content-Type": "application/json", "Set-Cookie": "private=yes" }); res.end(responseBody);
  }); }));
  const web = createServer(); const config = importConfig({ KNOWLEDGE_MANAGEMENT_ORIGIN: `http://127.0.0.1:${port(upstream)}`,
    KNOWLEDGE_API_KEY: "read-secret", KNOWLEDGE_IMPORT_ENABLED: enabled ? "1" : "0", KNOWLEDGE_IMPORT_KEY: "write-secret" });
  const middleware = importMiddleware(config, () => port(web));
  web.on("request", (req, res) => middleware(req, res, () => res.end("static"))); return listen(web);
}
async function call(s: Server, path: string, method = "GET", content = "", extra: IncomingHttpHeaders = {}) {
  const headers: IncomingHttpHeaders = { origin: `http://127.0.0.1:${port(s)}`, ...extra };
  if (method === "POST") Object.assign(headers, { "content-type": "application/octet-stream", "x-knowledge-intent": "single-file-import", "x-knowledge-library": "a".repeat(64), ...extra });
  return new Promise<{ status: number; text: string; headers: IncomingHttpHeaders }>((done, reject) => {
    const req = request({ hostname: "127.0.0.1", port: port(s), path, method, headers }, res => {
      let text = ""; res.on("data", b => text += b); res.on("end", () => done({ status: res.statusCode!, text, headers: res.headers }));
    }); req.on("error", reject); req.end(content);
  });
}
afterEach(async () => { seen.length = 0; for (const s of servers.splice(0)) { s.closeAllConnections(); await new Promise<void>(done => s.close(() => done())); } });
describe("D4 有界上传代理", () => {
  it("中文与空格文件名，原文转发且仅注入独立写凭据", async () => {
    const web = await setup(); const path = `/v1/workbench/imports?${new URLSearchParams({ filename: "中文 说明.md" })}`;
    const response = await call(web, path, "POST", "# 资料\nknowledge", { authorization: "attacker", cookie: "private=yes" });
    expect(response.status).toBe(200); expect(seen[0]?.body).toBe("# 资料\nknowledge");
    expect(seen[0]?.headers.authorization).toBe("Bearer write-secret"); expect(seen[0]?.headers.cookie).toBeUndefined();
    expect(response.headers["set-cookie"]).toBeUndefined(); expect(response.headers["cache-control"]).toBe("no-store");
  });
  it("默认只读配置允许能力读取，拒绝上传且不发起写请求", async () => {
    const web = await setup(false); expect((await call(web, "/v1/workbench/imports/capabilities")).status).toBe(200);
    expect(seen[0]?.headers.authorization).toBe("Bearer read-secret");
    expect((await call(web, "/v1/workbench/imports?filename=a.md", "POST", "text")).status).toBe(403); expect(seen).toHaveLength(1);
  });
  it.each(["/v1/workbench/imports?filename=..%2Fa.md", "/v1/workbench/imports?filename=a.pdf", "/v1/workbench/imports?filename=a.md&database=x", "/v1/workbench/imports?filename=a.md&filename=b.md"])("拒绝 %s", async path => {
    const web = await setup(); expect((await call(web, path, "POST", "text")).status).toBe(400); expect(seen).toHaveLength(0);
  });
  it("跨来源、错误意图、超量请求在转发前拒绝", async () => {
    const web = await setup(), path = "/v1/workbench/imports?filename=a.md";
    expect((await call(web, path, "POST", "text", { origin: "https://example.com" })).status).toBe(403);
    expect((await call(web, path, "POST", "text", { "x-knowledge-intent": "wrong" })).status).toBe(400);
    expect((await call(web, path, "POST", "", { "content-length": String(MAX_IMPORT_BYTES + 1) })).status).toBe(413);
    expect((await call(web, path, "POST", "x".repeat(MAX_IMPORT_BYTES + 1))).status).toBe(413);
    expect(seen).toHaveLength(0);
  });
  it("错误响应与成功响应中的凭据都不透传", async () => {
    const web = await setup(true, 500, '{"stack":"private","key":"write-secret"}');
    const response = await call(web, "/v1/workbench/imports?filename=a.md", "POST", "text");
    expect(response.status).toBe(500); expect(response.text).not.toContain("private");
    const unsafe = await setup(true, 200, '{"key":"write-secret"}');
    expect((await call(unsafe, "/v1/workbench/imports/capabilities")).status).toBe(502);
  });
  it("明确区分方法与参数范围", () => {
    expect(allowedImportPath("/v1/workbench/imports/capabilities?database=x", "GET")).toBe(false);
    expect(allowedImportPath("/v1/workbench/imports?filename=a.txt", "DELETE")).toBe(false);
    expect(importConfig({ KNOWLEDGE_MANAGEMENT_ORIGIN: "http://evil:8000", KNOWLEDGE_API_KEY: "read" })).toBeUndefined();
  });
  it("D5 任务上传注入请求标识，读取使用读凭据，重试无正文", async () => {
    const web = await setup(), id = "d5555555-5555-4555-8555-555555555555";
    const path = "/v1/workbench/imports/jobs?filename=a.md&policy=version";
    expect((await call(web, path, "POST", "knowledge", { "x-knowledge-request": id })).status).toBe(200);
    expect(seen[0]?.headers["x-knowledge-request"]).toBe(id);
    expect((await call(web, `/v1/workbench/imports/jobs/${id}`)).status).toBe(200);
    expect(seen[1]?.headers.authorization).toBe("Bearer read-secret");
    expect((await call(web, `/v1/workbench/imports/jobs/${id}/retry?attempt=1`, "POST")).status).toBe(200);
    expect(seen[2]?.body).toBe("");
    expect((await call(web, `/v1/workbench/imports/jobs/${id}/retry?attempt=1`, "POST", "bad")).status).toBe(400);
  });
  it("D5 白名单拒绝多余参数、非法策略与缺少请求标识", async () => {
    const web = await setup();
    expect((await call(web, "/v1/workbench/imports/jobs?filename=a.md&policy=version", "POST", "knowledge")).status).toBe(400);
    for (const path of ["/v1/workbench/imports/jobs?database=x", "/v1/workbench/imports/jobs/bad", "/v1/workbench/imports/jobs?filename=a.md&policy=delete", "/v1/workbench/imports/jobs?filename=a.md&policy=skip&policy=version"]) {
      expect(allowedImportPath(path, path.includes("filename") ? "POST" : "GET")).toBe(false);
    }
  });
});
