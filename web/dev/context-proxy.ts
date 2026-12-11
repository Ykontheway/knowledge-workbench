import { request, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { Plugin } from "vite";
import { managementConfig } from "./management-proxy.ts";
import { sameMutationOrigin } from "./mutation-proxy.ts";
import { MAX_CONTEXT_BYTES, validateParameters, validateContext, verifyContextHashes, type ContextParameters } from "../src/context/contracts.ts";

const prefix = "/v1/workbench/context";
function fail(res: ServerResponse, status: number) {
  if (res.destroyed || res.writableEnded) return;
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", Connection: "close" });
  res.end(JSON.stringify({ error: "context_unavailable" }));
}
function readBody(req: IncomingMessage, res: ServerResponse): Promise<Buffer | undefined> {
  return new Promise(resolve => {
    const chunks: Buffer[] = []; let size = 0, done = false;
    const finish = (body?: Buffer, status?: number) => {
      if (done) return; done = true; clearTimeout(timer);
      req.off("data", data); req.off("end", end); req.off("aborted", aborted); req.off("error", aborted); res.off("close", aborted);
      if (status) { fail(res, status); req.resume(); } resolve(body);
    };
    const data = (chunk: Buffer) => { size += chunk.length; if (size > 8192) finish(undefined, 413); else chunks.push(chunk); };
    const end = () => finish(Buffer.concat(chunks)); const aborted = () => finish(undefined, 400);
    const timer = setTimeout(() => finish(undefined, 408), 5000);
    req.on("data", data); req.once("end", end); req.once("aborted", aborted); req.once("error", aborted); res.once("close", aborted);
    if (req.aborted || res.destroyed) aborted();
  });
}
export function contextMiddleware(config: ReturnType<typeof managementConfig>, port: () => number) {
  return (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (!req.url?.startsWith(prefix)) { next(); return; }
    req.on("error", () => {});
    if (!sameMutationOrigin(req, port())) { fail(res, 403); return; }
    if (req.method !== "POST") { fail(res, 405); return; }
    if (req.url !== prefix || req.headers["content-type"] !== "application/json" || req.headers["x-knowledge-intent"] !== "knowledge-context" ||
        !/^[a-f0-9]{64}$/.test(String(req.headers["x-knowledge-library"] ?? ""))) { fail(res, 400); return; }
    const names = req.rawHeaders.filter((_, i) => i % 2 === 0).map(name => name.toLowerCase());
    const length = req.headers["content-length"];
    if (names.length !== new Set(names).size || (length !== undefined && (!/^\d+$/.test(length) || Number(length) > 8192))) { fail(res, 413); return; }
    if (!config) { fail(res, 503); return; }
    void readBody(req, res).then(bytes => {
      if (!bytes || res.destroyed || res.writableEnded) return;
      let parameters: ContextParameters;
      try {
        const raw = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
        const value: unknown = JSON.parse(raw);
        parameters = validateParameters(value);
        // 重编码只转发已验证的三个参数。
      } catch { fail(res, 400); return; }
      const body = Buffer.from(JSON.stringify(parameters));
      const upstream = request({ hostname: config.hostname, port: config.port, path: prefix, method: "POST", agent: false,
        headers: { Authorization: `Bearer ${config.apiKey}`, Accept: "application/json", "Content-Type": "application/json", "Content-Length": String(body.length),
          Origin: `http://127.0.0.1:${port()}`, "X-Knowledge-Library": String(req.headers["x-knowledge-library"]), "X-Knowledge-Intent": "knowledge-context" } }, response => {
        const status = response.statusCode ?? 502;
        if (status !== 200 || !response.headers["content-type"]?.startsWith("application/json")) { response.resume(); fail(res, status >= 400 && status <= 599 ? status : 502); return; }
        const chunks: Buffer[] = []; let size = 0;
        response.on("data", (chunk: Buffer) => { size += chunk.length; if (size > MAX_CONTEXT_BYTES) { fail(res, 502); upstream.destroy(); } else chunks.push(chunk); });
        response.on("error", () => fail(res, 502)); response.on("aborted", () => fail(res, 502));
        response.on("end", () => {
          void (async () => {
          if (res.destroyed || res.writableEnded) return;
          try {
            const raw = Buffer.concat(chunks).toString("utf8"); const value: unknown = JSON.parse(raw);
            await verifyContextHashes(validateContext(value, parameters, "live", String(req.headers["x-knowledge-library"])));
            if (raw.includes(config.apiKey) || JSON.stringify(value).includes(config.apiKey)) throw Error();
            if (res.destroyed || res.writableEnded) return;
            res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(raw);
          } catch { fail(res, 502); }
          })().catch(() => fail(res, 502));
        });
      });
      upstream.on("error", () => fail(res, 502)); upstream.setTimeout(10000, () => { fail(res, 504); upstream.destroy(); });
      res.once("close", () => upstream.destroy()); upstream.end(body);
    }).catch(() => fail(res, 502));
  };
}
export function contextProxy(): Plugin {
  return { name: "workbench-context", apply: "serve", configureServer(server) {
    if (server.config.mode === "replay") return;
    server.middlewares.use(contextMiddleware(managementConfig(process.env), () => {
      const address = server.httpServer?.address(); return address && typeof address !== "string" ? (address as AddressInfo).port : 0;
    }));
  } };
}
