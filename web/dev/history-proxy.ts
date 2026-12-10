import type { AddressInfo } from "node:net";
import type { Plugin } from "vite";
import { managementConfig, readonlyProxyMiddleware } from "./management-proxy.ts";
// 常量独立于样例模块，服务端代理不加载公开 fixture。
const MAX_HISTORY_BYTES = 2 * 1024 * 1024;
const prefix = "/v1/workbench/history";
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export function allowedHistoryPath(raw: string) {
  if (raw.length > 1024 || /[#\\\s]/.test(raw)) return false;
  const [path, query = "", extra] = raw.split("?");
  if (extra !== undefined || !path?.startsWith(`${prefix}/`) || !uuid.test(path.slice(prefix.length+1))) return false;
  const params = new URLSearchParams(query), pairs = [...params], resource = params.get("resource");
  const allowed = ["checksum", "library_id", "resource", "limit", "offset", ...(resource === "lineage" ? ["lineage_id"] : [])];
  return ["versions", "units", "lineage"].includes(resource ?? "") && pairs.length === allowed.length && new Set(pairs.map(([k]) => k)).size === pairs.length
    && pairs.every(([k,v]) => {
      if (!allowed.includes(k)) return false;
      if (k === "resource") return true;
      if (k === "lineage_id") return uuid.test(v);
      if (["limit", "offset"].includes(k)) return /^(0|[1-9][0-9]{0,5})$/.test(v) && (k === "limit" ? Number(v)>=1 && Number(v)<=100 : Number(v)<=100000);
      return /^[a-f0-9]{64}$/.test(v);
    });
}
export function historyProxy(): Plugin {
  return { name: "workbench-history", apply: "serve", configureServer(server) {
    if (server.config.mode === "replay") return;
    server.middlewares.use(readonlyProxyMiddleware(managementConfig(process.env), () => {
      const address = server.httpServer?.address(); return address && typeof address !== "string" ? (address as AddressInfo).port : 0;
    }, prefix, allowedHistoryPath, MAX_HISTORY_BYTES));
  } };
}
