import type { AddressInfo } from "node:net";
import type { Plugin } from "vite";
import { managementConfig, readonlyProxyMiddleware } from "./management-proxy.ts";
import { MAX_EVIDENCE_BYTES } from "../src/evidence/contracts.ts";
const prefix = "/v1/workbench/evidence";
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export function allowedEvidencePath(raw: string): boolean {
  if (raw.length > 1024 || /[#\\\s]/.test(raw)) return false;
  const [path, query = "", extra] = raw.split("?");
  if (extra !== undefined || !path?.startsWith(`${prefix}/`) || !uuid.test(path.slice(prefix.length + 1))) return false;
  const pairs = [...new URLSearchParams(query)];
  return pairs.length === 3 && new Set(pairs.map(([key]) => key)).size === 3
    && pairs.every(([key, value]) => key === "document_id" ? uuid.test(value) : ["checksum", "library_id"].includes(key) && /^[a-f0-9]{64}$/.test(value));
}
export function evidenceProxy(): Plugin {
  return { name: "workbench-exact-evidence", apply: "serve", configureServer(server) {
    if (server.config.mode === "replay") return;
    server.middlewares.use(readonlyProxyMiddleware(managementConfig(process.env), () => {
      const address = server.httpServer?.address(); return address && typeof address !== "string" ? (address as AddressInfo).port : 0;
    }, prefix, allowedEvidencePath, MAX_EVIDENCE_BYTES));
  } };
}
