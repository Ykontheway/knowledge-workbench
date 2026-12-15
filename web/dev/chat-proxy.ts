import { request, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { Plugin } from "vite";
import { sameMutationOrigin } from "./mutation-proxy.ts";
import { importConfig } from "./import-proxy.ts";
const MAX_CHAT_BYTES = 4 * 1024 * 1024;

const prefix = "/v1/workbench/chat";
export function allowedChatPath(raw: string, method: string): boolean {
  const id = "[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}";
  if (raw.length > 2048 || /[#\\\s]/.test(raw)) return false;
  if (method === "GET")
    return (
      raw === `${prefix}/capabilities` ||
      raw === `${prefix}/sessions` ||
      new RegExp(
        `^${prefix}/sessions\\?offset=(0|[1-9][0-9]{0,4}|100000)$`,
      ).test(raw) ||
      new RegExp(`^${prefix}/sessions/${id}(?:/export)?$`).test(raw)
    );
  return (
    method === "POST" &&
    ([`${prefix}/models`, `${prefix}/import`, `${prefix}/sessions`].includes(
      raw,
    ) ||
      new RegExp(`^${prefix}/sessions/${id}(?:/send)?$`).test(raw))
  );
}
function fail(res: ServerResponse, status: number) {
  if (res.destroyed || res.writableEnded) return;
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    Connection: "close",
  });
  res.end(JSON.stringify({ error: "chat_request_unavailable" }));
}
function body(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<Buffer | undefined> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0,
      finished = false;
    const finish = (value?: Buffer, status?: number) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      req.off("data", data);
      req.off("end", end);
      req.off("aborted", aborted);
      req.off("error", aborted);
      res.off("close", aborted);
      if (status) {
        fail(res, status);
        req.resume();
      }
      resolve(value);
    };
    const data = (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_CHAT_BYTES || (req.method === "GET" && size > 0))
        finish(undefined, 413);
      else chunks.push(chunk);
    };
    const end = () => finish(Buffer.concat(chunks));
    const aborted = () => finish(undefined, 400);
    const timer = setTimeout(() => finish(undefined, 408), 15_000);
    req.on("data", data);
    req.once("end", end);
    req.once("aborted", aborted);
    req.once("error", aborted);
    res.once("close", aborted);
    if (req.aborted || res.destroyed) aborted();
  });
}
export function chatMiddleware(
  config: ReturnType<typeof importConfig>,
  port: () => number,
) {
  return (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const path = req.url ?? "";
    if (!path.startsWith(prefix)) {
      next();
      return;
    }
    req.on("error", () => {});
    if (!config) {
      fail(res, 503);
      return;
    }
    if (!sameMutationOrigin(req, port())) {
      fail(res, 403);
      return;
    }
    if (!["GET", "POST"].includes(req.method ?? "")) {
      fail(res, 405);
      return;
    }
    if (!allowedChatPath(path, req.method!)) {
      fail(res, 400);
      return;
    }
    const names = req.rawHeaders
      .filter((_, i) => i % 2 === 0)
      .map((name) => name.toLowerCase());
    if (names.length !== new Set(names).size) {
      fail(res, 400);
      return;
    }
    const length = req.headers["content-length"];
    if (
      length !== undefined &&
      (!/^\d+$/.test(length) || Number(length) > MAX_CHAT_BYTES)
    ) {
      fail(res, 413);
      return;
    }
    const post = req.method === "POST";

    if (
      !post &&
      (req.headers["transfer-encoding"] ||
        (length !== undefined && length !== "0"))
    ) {
      fail(res, 400);
      return;
    }
    if (post && !config.writeKey) {
      fail(res, 403);
      return;
    }
    if (
      post &&
      (req.headers["content-type"] !== "application/json" ||
        req.headers["x-knowledge-intent"] !== "chat-write" ||
        !/^[a-f0-9]{64}$/.test(
          String(req.headers["x-knowledge-library"] ?? ""),
        ))
    ) {
      fail(res, 400);
      return;
    }
    void body(req, res)
      .then((bytes) => {
        if (!bytes || res.destroyed || res.writableEnded) return;
        const headers: Record<string, string> = {
          Authorization: `Bearer ${post ? config.writeKey : config.apiKey}`,
          Accept: "application/json",
        };
        if (post)
          Object.assign(headers, {
            "Content-Type": "application/json",
            "Content-Length": String(bytes.length),
            Origin: `http://127.0.0.1:${port()}`,
            "X-Knowledge-Intent": "chat-write",
            "X-Knowledge-Library": req.headers["x-knowledge-library"],
          });
        const upstream = request(
          {
            hostname: config.hostname,
            port: config.port,
            path,
            method: req.method,
            headers,
            agent: false,
          },
          (response) => {
            if (
              response.statusCode !== 200 ||
              !response.headers["content-type"]?.startsWith("application/json")
            ) {
              response.resume();
              fail(
                res,
                response.statusCode && response.statusCode >= 400
                  ? response.statusCode
                  : 502,
              );
              return;
            }
            let size = 0;
            const chunks: Buffer[] = [];
            response.on("data", (chunk: Buffer) => {
              size += chunk.length;
              if (size > 8 * 1024 * 1024) {
                fail(res, 502);
                upstream.destroy();
              } else chunks.push(chunk);
            });
            response.on("error", () => fail(res, 502));
            response.on("aborted", () => fail(res, 502));
            response.on("end", () => {
              if (res.destroyed || res.writableEnded) return;
              try {
                const text = Buffer.concat(chunks).toString("utf8"),
                  normalized = JSON.stringify(JSON.parse(text));
                if (
                  [config.apiKey, config.writeKey].some(
                    (key) =>
                      key && (text.includes(key) || normalized.includes(key)),
                  )
                )
                  throw Error();
                res.writeHead(200, {
                  "Content-Type": "application/json",
                  "Cache-Control": "no-store",
                });
                res.end(text);
              } catch {
                fail(res, 502);
              }
            });
          },
        );
        upstream.on("error", () => fail(res, 502));
        upstream.setTimeout(150_000, () => {
          fail(res, 504);
          upstream.destroy();
        });
        res.once("close", () => upstream.destroy());
        upstream.end(post ? bytes : undefined);
      })
      .catch(() => fail(res, 502));
  };
}
export function chatProxy(): Plugin {
  return {
    name: "workbench-chat",
    apply: "serve",
    configureServer(server) {
      if (server.config.mode === "replay") return;
      server.middlewares.use(
        chatMiddleware(importConfig(process.env), () => {
          const addr = server.httpServer?.address();
          return addr && typeof addr !== "string"
            ? (addr as AddressInfo).port
            : 0;
        }),
      );
    },
  };
}
