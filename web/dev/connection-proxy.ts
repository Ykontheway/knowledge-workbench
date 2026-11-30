import type { IncomingMessage, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { Plugin } from "vite";
import { managementConfig, sameOriginRequest } from "./management-proxy.ts";
import { validateManagementResponse } from "../src/management/validation.ts";
import { EXPECTED_BACKEND_VERSION, type ConnectionReport } from "../src/entry/connection-types.ts";

type Config = NonNullable<ReturnType<typeof managementConfig>>;
type Fetcher = typeof fetch;

async function readJson(response: Response): Promise<unknown> {
  if (!response.headers.get("content-type")?.startsWith("application/json") || !response.body) throw new Error("invalid_json");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const result = await reader.read();
      if (result.done) break;
      bytes += result.value.byteLength;
      if (bytes > 64 * 1024) throw new Error("response_too_large");
      chunks.push(result.value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function connectionReport(config: Config | undefined, fetcher: Fetcher = fetch): Promise<ConnectionReport> {
  const hostname = config?.hostname === "::1" ? "[::1]" : config?.hostname;
  const serviceOrigin = config ? `http://${hostname}:${config.port}` : null;
  const base = { backendVersion: null, serviceOrigin, checkedAt: new Date().toISOString() };
  if (!config) return { ...base, state: "unconfigured" };
  const signal = AbortSignal.timeout(4000);
  let version: string;
  try {
    const health = await fetcher(`${serviceOrigin}/health`, { signal, redirect: "error", headers: { accept: "application/json" } });
    if (!health.ok) throw new Error("health_unavailable");
    const payload = await readJson(health) as Record<string, unknown> | null;
    if (!payload || payload.status !== "ok" || typeof payload.version !== "string" || !/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(payload.version) || payload.version.length > 48) throw new Error("invalid_health");
    version = payload.version;
  } catch { return { ...base, state: "offline" }; }
  const checked = { ...base, backendVersion: version };
  if (version !== EXPECTED_BACKEND_VERSION) return { ...checked, state: "incompatible" };
  try {
    const management = await fetcher(`${serviceOrigin}/v1/management/jobs?limit=1&offset=0`, {
      signal, redirect: "error", headers: { accept: "application/json", authorization: `Bearer ${config.apiKey}` },
    });
    if (management.status === 401 || management.status === 403) return { ...checked, state: "unauthorized" };
    if (!management.ok) return { ...checked, state: "degraded" };
    validateManagementResponse("ListJobsResponse", await readJson(management));
    return { ...checked, state: "ready" };
  } catch { return { ...checked, state: "degraded" }; }
}

export function connectionMiddleware(config: Config | undefined, port: () => number) {
  return (req: IncomingMessage, res: ServerResponse, next: () => void): void => {
    if (!req.url?.startsWith("/__workbench/")) { next(); return; }
    if (req.url !== "/__workbench/status" || req.method !== "GET" || !sameOriginRequest(req, port()) ||
        req.headers["transfer-encoding"] || (req.headers["content-length"] && req.headers["content-length"] !== "0")) {
      res.writeHead(403, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify({ error: "connection_request_rejected" }));
      return;
    }
    void connectionReport(config).then(report => {
      if (res.destroyed) return;
      res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify(report));
    }).catch(() => {
      if (res.destroyed) return;
      res.writeHead(503, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify({ error: "connection_check_failed" }));
    });
  };
}

export function connectionProxy(): Plugin {
  return {
    name: "workbench-connection-status", apply: "serve",
    configureServer(server) {
      if (server.config.mode === "replay") return;
      const config = managementConfig(process.env);
      server.middlewares.use(connectionMiddleware(config, () => {
        const address = server.httpServer?.address();
        return address && typeof address !== "string" ? (address as AddressInfo).port : 0;
      }));
    },
  };
}
