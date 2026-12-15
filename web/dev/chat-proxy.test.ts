import {
  createServer,
  request,
  type Server,
  type IncomingHttpHeaders,
} from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, it } from "vitest";
import { importConfig } from "./import-proxy";
import { allowedChatPath, chatMiddleware } from "./chat-proxy";
const servers: Server[] = [],
  seen: { headers: IncomingHttpHeaders; body: string }[] = [];
const port = (s: Server) => (s.address() as AddressInfo).port;
async function listen(s: Server) {
  servers.push(s);
  await new Promise<void>((done) => s.listen(0, "127.0.0.1", done));
  return s;
}
async function setup(
  enabled = true,
  status = 200,
  result = '{"schemaVersion":1}',
) {
  const upstream = await listen(
    createServer((req, res) => {
      let body = "";
      req.on("data", (b) => (body += b));
      req.on("end", () => {
        seen.push({ headers: req.headers, body });
        res.writeHead(status, {
          "Content-Type": "application/json",
          "Set-Cookie": "private=1",
        });
        res.end(result);
      });
    }),
  );
  const web = createServer(),
    config = importConfig({
      KNOWLEDGE_MANAGEMENT_ORIGIN: `http://127.0.0.1:${port(upstream)}`,
      KNOWLEDGE_API_KEY: "read-secret",
      KNOWLEDGE_IMPORT_KEY: "write-secret",
      KNOWLEDGE_IMPORT_ENABLED: enabled ? "1" : "0",
    });
  const middleware = chatMiddleware(config, () => port(web));
  web.on("request", (req, res) =>
    middleware(req, res, () => res.end("static")),
  );
  return listen(web);
}
async function call(
  s: Server,
  path: string,
  method = "POST",
  body = "{}",
  extra: IncomingHttpHeaders = {},
) {
  return new Promise<{
    status: number;
    text: string;
    headers: IncomingHttpHeaders;
  }>((done, reject) => {
    const req = request(
      {
        hostname: "127.0.0.1",
        port: port(s),
        path,
        method,
        headers: {
          origin: `http://127.0.0.1:${port(s)}`,
          ...(method === "POST"
            ? {
                "content-type": "application/json",
                "x-knowledge-intent": "chat-write",
                "x-knowledge-library": "a".repeat(64),
              }
            : {}),
          ...extra,
        },
      },
      (res) => {
        let text = "";
        res.on("data", (b) => (text += b));
        res.on("end", () =>
          done({ status: res.statusCode!, text, headers: res.headers }),
        );
      },
    );
    req.on("error", reject);
    req.end(method === "POST" ? body : undefined);
  });
}
afterEach(async () => {
  seen.length = 0;
  for (const s of servers.splice(0)) {
    s.closeAllConnections();
    await new Promise<void>((done) => s.close(() => done()));
  }
});
const id = "01300000-0000-4000-8000-000000000001",
  prefix = "/v1/workbench/chat";
it("会话、模型、导入和发送路径白名单拒绝未知参数与变形路径", () => {
  for (const path of [
    `${prefix}/models`,
    `${prefix}/import`,
    `${prefix}/sessions`,
    `${prefix}/sessions/${id}`,
    `${prefix}/sessions/${id}/send`,
  ])
    expect(allowedChatPath(path, "POST")).toBe(true);
  for (const path of [
    `${prefix}/capabilities`,
    `${prefix}/sessions?offset=20`,
    `${prefix}/sessions/${id}/export`,
  ])
    expect(allowedChatPath(path, "GET")).toBe(true);
  for (const path of [
    `${prefix}/sessions?offset=01`,
    `${prefix}/sessions?offset=0&offset=0`,
    `${prefix}/sessions/${id}?key=secret`,
    `${prefix}/sessions/../models`,
  ])
    expect(allowedChatPath(path, "GET")).toBe(false);
});
it("读写使用各自凭据，保留 JSON 中文，清除上游 cookie", async () => {
  const web = await setup();
  const result = await call(
    web,
    `${prefix}/models`,
    "POST",
    '{"models":[],"secrets":{"x":"fake-provider-key"}}',
  );
  expect(result.status).toBe(200);
  expect(seen[0]!.headers.authorization).toBe("Bearer write-secret");
  expect(seen[0]!.body).toContain("fake-provider-key");
  expect(result.headers["set-cookie"]).toBeUndefined();
  await call(web, `${prefix}/capabilities`, "GET");
  expect(seen[1]!.headers.authorization).toBe("Bearer read-secret");
});
it("错误来源、只读写入、错误 intent 和超限导入在代理拒绝", async () => {
  const disabled = await setup(false);
  expect((await call(disabled, `${prefix}/models`)).status).toBe(403);
  const web = await setup();
  expect(
    (
      await call(web, `${prefix}/sessions`, "POST", "{}", {
        origin: "https://evil.invalid",
      })
    ).status,
  ).toBe(403);
  expect(
    (
      await call(web, `${prefix}/sessions`, "POST", "{}", {
        "x-knowledge-intent": "task-save",
      })
    ).status,
  ).toBe(400);
  expect(
    (
      await call(
        web,
        `${prefix}/import`,
        "POST",
        "x".repeat(4 * 1024 * 1024 + 1),
      )
    ).status,
  ).toBe(413);
  expect(seen).toHaveLength(0);
});
it("保留真实冲突状态且拦截服务凭据反射", async () => {
  const conflict = await setup(true, 409);
  expect((await call(conflict, `${prefix}/sessions`)).status).toBe(409);
  const leaked = await setup(true, 200, '{"reply":"write-secret"}');
  const result = await call(leaked, `${prefix}/sessions`);
  expect(result.status).toBe(502);
  expect(result.text).not.toContain("write-secret");
});
