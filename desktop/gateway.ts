// Production uses the same bounded/authenticated middleware as the development UI.
// Vite plugin factories are never instantiated and Vite is not a runtime dependency.
import { createServer } from "node:http";
import { connectionMiddleware } from "../web/dev/connection-proxy.ts";
import { managementConfig, managementMiddleware } from "../web/dev/management-proxy.ts";
import { importConfig, importMiddleware } from "../web/dev/import-proxy.ts";
import { libraryProxy } from "../web/dev/library-proxy.ts";
import { taskMiddleware } from "../web/dev/task-proxy.ts";
import { chatMiddleware } from "../web/dev/chat-proxy.ts";
import { toolMiddleware } from "../web/dev/tool-proxy.ts";
import { searchMiddleware } from "../web/dev/search-proxy.ts";
import { contextMiddleware } from "../web/dev/context-proxy.ts";
import { evidenceProxy } from "../web/dev/evidence-proxy.ts";
import { documentProxy } from "../web/dev/document-proxy.ts";
import { historyProxy } from "../web/dev/history-proxy.ts";
import { diffProxy } from "../web/dev/diff-proxy.ts";

export function createGateway(env: Record<string, string | undefined>, port: number, runtime: any) {
  const handlers: any[] = [];
  // Existing read-only plugins only register middleware. Supply a minimal registration
  // adapter; this is not a Vite server and serves no development code or filesystem.
  const adapter: any = { config: { mode: "production" }, httpServer: { address: () => ({ port }) }, middlewares: { use: (fn: any) => handlers.push(fn) } };
  const before = { ...process.env };
  Object.assign(process.env, env);
  try {
    for (const plugin of [libraryProxy(), evidenceProxy(), documentProxy(), historyProxy(), diffProxy()]) {
      const hook: any = plugin.configureServer;
      (typeof hook === "function" ? hook : hook.handler)(adapter);
    }
  } finally {
    for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key];
    Object.assign(process.env, before);
  }
  const read = managementConfig(env), write = importConfig(env);
  handlers.unshift(connectionMiddleware(read, () => port, runtime), importMiddleware(write, () => port), taskMiddleware(write, () => port), chatMiddleware(write, () => port), toolMiddleware(write, () => port), searchMiddleware(read, () => port), contextMiddleware(read, () => port));
  handlers.push(managementMiddleware(read, () => port));
  const server = createServer((req, res) => {
    // The socket is private to main; other local HTTP callers cannot invoke this gateway.
    if (req.headers["x-workbench-gateway"] !== env.KNOWLEDGE_GATEWAY_KEY) { res.writeHead(403); res.end(); return; }
    delete req.headers["x-workbench-gateway"];
    req.rawHeaders = req.rawHeaders.filter((_, i, all) => (i % 2 === 0 ? all[i] : all[i - 1])?.toLowerCase() !== "x-workbench-gateway");
    let index = 0;
    const next = () => {
      const handler = handlers[index++];
      if (handler) handler(req, res, next);
      else { res.writeHead(404, { "Content-Type": "application/json" }); res.end('{"error":"desktop_route_rejected"}'); }
    };
    next();
  });
  return server;
}
