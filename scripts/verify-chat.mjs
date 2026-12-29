// 用本机 HTTP 夹具验证真实 Python + 生产网关 + 桌面 IPC；不调用付费模型。
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { ServiceHost } from "../desktop/service.mjs";
import { RequestBridge } from "../desktop/bridge.mjs";
import { root, runtimeCommand } from "./runtime.mjs";
const directory = await mkdtemp(resolve(tmpdir(), "knowledge-chat-")),
  seen = [],
  checks = [];
const provider = createServer((req, res) => {
  let content = "";
  req.on("data", (bytes) => (content += bytes));
  req.on("end", () => {
    const body = JSON.parse(content);
    seen.push({ path: req.url, body });
    res.writeHead(req.url.startsWith("/first/") ? 429 : 200, {
      "Content-Type": "application/json",
    });
    res.end(
      JSON.stringify(
        req.url.startsWith("/first/")
          ? { error: "rate_limit_fixture" }
          : req.url.endsWith("/messages")
            ? {
                content: [{ type: "text", text: "第二个模型接续完成。" }],
                stop_reason: "end_turn",
                usage: { input_tokens: 20, output_tokens: 10 },
              }
            : {
                choices: [
                  {
                    message: { content: "OpenAI 兼容接续完成。" },
                    finish_reason: "stop",
                  },
                ],
                usage: { prompt_tokens: 20, completion_tokens: 10 },
              },
      ),
    );
  });
});
await new Promise((done) => provider.listen(0, "127.0.0.1", done));
const base = `http://127.0.0.1:${provider.address().port}`;
const host = new ServiceHost({
  command: runtimeCommand(),
  cwd: root,
  database: resolve(directory, "中文 会话.db"),
  examples: resolve(root, "examples"),
});
const bridge = new RequestBridge(host);
const check = (name, value) => {
  assert(value, name);
  checks.push(name);
};
async function request(path, body, libraryId) {
  const value = await bridge.request({
    path,
    id: randomUUID(),
    method: body === undefined ? "GET" : "POST",
    headers:
      body === undefined
        ? {}
        : {
            "content-type": "application/json",
            "x-knowledge-library": libraryId,
            "x-knowledge-intent": "chat-write",
          },
    ...(body === undefined
      ? {}
      : { body: new TextEncoder().encode(JSON.stringify(body)) }),
  });
  assert.equal(
    value.status,
    200,
    `${path}: ${new TextDecoder().decode(value.body)}`,
  );
  return JSON.parse(new TextDecoder().decode(value.body));
}
try {
  await host.start(true);
  check("production_service_ready", host.state === "ready");
  const capability = await request("/v1/workbench/chat/capabilities"),
    libraryId = capability.libraryId;
  const p = (id, provider, path) => ({
    id,
    label: id,
    provider,
    model: "fixture-model",
    baseUrl: base + path,
    keyEnv: "",
    categories: ["general", "code"],
    maxInputChars: 32000,
    maxOutputTokens: 100,
    enabled: true,
  });
  await request(
    "/v1/workbench/chat/models",
    {
      models: [
        p("first", "openai", "/first"),
        p("second", "anthropic", "/second"),
        p("third", "openai", "/third"),
      ],
      secrets: {},
    },
    libraryId,
  );
  const created = await request(
    "/v1/workbench/chat/sessions",
    { title: "桌面真实会话" },
    libraryId,
  );
  const path = `/v1/workbench/chat/sessions/${created.id}`;
  const input = {
    id: randomUUID(),
    revision: created.revision,
    parentId: null,
    text: "请用 Python 继续这个任务。",
    mode: "auto",
    modelId: "",
    category: "auto",
    fallback: true,
    allowTextOnly: false,
  };
  const sent = await request(path + "/send", input, libraryId);
  check(
    "automatic_route_and_429_fallback",
    sent.requests[0].status === "completed" &&
      sent.requests[0].attempts[0].error === "http_429" &&
      sent.requests[0].attempts[1].modelId === "second",
  );
  check(
    "desktop_model_text_persisted",
    sent.messages[1].content === "第二个模型接续完成。",
  );
  const replay = await request(path + "/send", input, libraryId);
  check(
    "same_request_no_duplicate_charge",
    seen.length === 2 && replay.revision === sent.revision,
  );
  const next = await request(
    path + "/send",
    {
      ...input,
      id: randomUUID(),
      revision: sent.revision,
      parentId: sent.activeLeafId,
      text: "下一轮手动换模型。",
      mode: "manual",
      modelId: "third",
      fallback: false,
    },
    libraryId,
  );
  check(
    "manual_switch_same_branch",
    next.messages.length === 4 && next.messages[3].metadata.modelId === "third",
  );
  check(
    "new_model_received_complete_history",
    seen.at(-1).body.messages.length === 3 &&
      seen.at(-1).body.messages[1].content === sent.messages[1].content,
  );
  const exported = await request(path + "/export");
  check(
    "full_json_and_markdown_export",
    exported.session.messages.length === 4 &&
      exported.markdown.includes("OpenAI 兼容接续完成。"),
  );
  // Desktop accepts the same 4 MiB input cap as the backend; a >1 MiB archive must pass IPC.
  const large = {
    ...next,
    id: randomUUID(),
    title: "较大归档",
    source: { format: "workbench", raw: { text: "x".repeat(1100 * 1024) } },
    requests: [],
  };
  const imported = await request(
    "/v1/workbench/chat/import",
    { format: "workbench", data: large },
    libraryId,
  );
  check(
    "desktop_archive_above_old_1mb_limit",
    imported.importedIds[0] === large.id,
  );
  await host.stop();
  await host.start(false);
  const resumed = await request(path);
  check(
    "restart_readonly_keeps_session_and_models",
    resumed.messages.length === 4 &&
      (await request("/v1/workbench/chat/capabilities")).models.length === 3,
  );
  const denied = await bridge.request({
    path: "/v1/workbench/chat/sessions",
    method: "POST",
    body: new TextEncoder().encode('{"title":"blocked"}'),
    id: randomUUID(),
    headers: {
      "content-type": "application/json",
      "x-knowledge-intent": "chat-write",
      "x-knowledge-library": libraryId,
    },
  });
  check("readonly_chat_writes_blocked", denied.status === 403);
  console.log(
    JSON.stringify(
      {
        status: "passed",
        runtime: process.env.KNOWLEDGE_RUNTIME ? "frozen" : "python",
        checks,
      },
      null,
      2,
    ),
  );
} finally {
  bridge.close();
  await host.stop(true);
  provider.closeAllConnections();
  await new Promise((done) => provider.close(done));
  await rm(directory, { recursive: true, force: true });
}
