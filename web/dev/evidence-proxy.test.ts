// @vitest-environment node
import { createServer, request, type Server, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { allowedEvidencePath } from "./evidence-proxy";
import { readonlyProxyMiddleware } from "./management-proxy";
import { MAX_EVIDENCE_BYTES } from "../src/evidence/contracts";

const prefix = "/v1/workbench/evidence", unit = "00000000-0000-0000-0000-000000000001", doc = "00000000-0000-0000-0000-000000000002";
const path = `${prefix}/${unit}?document_id=${doc}&checksum=${"a".repeat(64)}&library_id=${"b".repeat(64)}`;
const servers: Server[] = [], seen: { path?: string; headers: IncomingHttpHeaders }[] = [];
const port = (s: Server) => (s.address() as AddressInfo).port;
async function listen(s: Server) { servers.push(s); await new Promise<void>(done => s.listen(0, "127.0.0.1", done)); return s; }
async function setup(status = 200, body = '{"data":"public"}') {
  const upstream = await listen(createServer((req, res) => { seen.push({ path: req.url, headers: req.headers }); res.writeHead(status, { "Content-Type": "application/json", "Set-Cookie": "secret=yes" }); res.end(body); }));
  const web = createServer(); const middleware = readonlyProxyMiddleware({ hostname: "127.0.0.1", port: port(upstream), apiKey: "evidence-read-secret" }, () => port(web), prefix, allowedEvidencePath, MAX_EVIDENCE_BYTES);
  web.on("request", (req, res) => middleware(req, res, () => res.end("static"))); return listen(web);
}
function call(s: Server, url = path, method = "GET", headers: IncomingHttpHeaders = {}) {
  return new Promise<{ status: number; text: string; headers: IncomingHttpHeaders }>((done, fail) => {
    const req = request({ hostname: "127.0.0.1", port: port(s), path: url, method, headers }, res => { let text = ""; res.on("data", b => text += b); res.on("end", () => done({ status: res.statusCode!, text, headers: res.headers })); });
    req.on("error", fail); req.end();
  });
}
afterEach(async () => { seen.length = 0; for (const s of servers.splice(0)) { s.closeAllConnections(); await new Promise<void>(done => s.close(() => done())); } });
describe("D7 完整证据代理", () => {
  it("固定文档、checksum 和库引用，仅注入读凭据", async () => {
    const s = await setup(); const response = await call(s, path, "GET", { cookie: "secret=yes", authorization: "browser-secret" });
    expect(response.status).toBe(200); expect(seen[0]?.path).toBe(path); expect(seen[0]?.headers.authorization).toBe("Bearer evidence-read-secret");
    expect(seen[0]?.headers.cookie).toBeUndefined(); expect(response.headers["set-cookie"]).toBeUndefined(); expect(response.headers["cache-control"]).toBe("no-store");
  });
  it("跨来源、写入、任意路径与重复／缺失参数在上游前拒绝", async () => {
    const s = await setup(); expect((await call(s, path, "GET", { origin: "https://other.example" })).status).toBe(403);
    expect((await call(s, path, "POST")).status).toBe(405);
    for (const url of [path + "&database=private", path + "&checksum=" + "a".repeat(64), `${prefix}/${unit}`, path.replace(unit, "bad"), path.replace(doc, "bad"), path + "/extra"]) expect((await call(s, url)).status).toBe(400);
    expect(seen).toHaveLength(0);
  });
  it("证据不可用保留状态码，但不透传错误详情或正文", async () => {
    const s = await setup(410, '{"private":"evidence-read-secret"}'); const response = await call(s);
    expect(response.status).toBe(410); expect(response.text).not.toContain("evidence-read-secret"); expect(response.text).not.toContain("private");
  });
  it("超大响应和凭据出现在成功正文时被拒绝", async () => {
    for (const body of [JSON.stringify({ text: "x".repeat(MAX_EVIDENCE_BYTES) }), '{"text":"evidence-read-secret"}']) {
      const s = await setup(200, body); expect((await call(s)).status).toBe(502);
    }
  });
});
