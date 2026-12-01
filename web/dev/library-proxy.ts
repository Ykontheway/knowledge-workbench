import type { AddressInfo } from "node:net";
import type { Plugin } from "vite";
import { managementConfig, readonlyProxyMiddleware } from "./management-proxy.ts";

const prefix = "/v1/workbench/library";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function allowedLibraryPath(raw: string): boolean {
  if (raw.length > 1024 || /[#\\\s]/.test(raw)) return false;
  const [path, query = "", extra] = raw.split("?");
  if (extra !== undefined || ![`${prefix}/sources`, `${prefix}/documents`].includes(path ?? "")) return false;
  const seen = new Set<string>();
  for (const [key, value] of new URLSearchParams(query)) {
    if (seen.has(key)) return false;
    seen.add(key);
    if (key === "source_id") {
      if (path !== `${prefix}/documents` || !uuid.test(value)) return false;
    } else if (key === "limit" || key === "offset") {
      if (!/^(0|[1-9]\d*)$/.test(value) || Number(value) > (key === "limit" ? 100 : 100_000) || (key === "limit" && Number(value) < 1)) return false;
    } else return false;
  }
  return true;
}

export function libraryProxy(): Plugin {
  return {
    name: "workbench-library-readonly", apply: "serve",
    configureServer(server) {
      if (server.config.mode === "replay") return;
      server.middlewares.use(readonlyProxyMiddleware(managementConfig(process.env), () => {
        const address = server.httpServer?.address();
        return address && typeof address !== "string" ? (address as AddressInfo).port : 0;
      }, prefix, allowedLibraryPath, 1024 * 1024));
    },
  };
}
