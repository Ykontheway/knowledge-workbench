// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ChatPage } from "./ChatPage";
import { ChatClient } from "./client";
import { sampleCapability, sampleSession } from "./sample";
import { validateSession } from "./contracts";
import { parseHashRoute } from "../management/route";
import { previewRouteAllowed } from "../preview";
let container: HTMLDivElement, root: ReturnType<typeof createRoot>;
beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal("crypto", webcrypto);
  localStorage.clear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});
const button = (text: string) =>
  [...container.querySelectorAll("button")].find(
    (b) => b.textContent === text,
  )!;
async function render(sample = true) {
  await act(async () =>
    root.render(
      createElement(ChatPage, {
        route: {
          view: "chat",
          mode: sample ? "sample" : "live",
          kind: "browse",
        },
        preview: sample,
      }),
    ),
  );
}
async function input(selector: string, value: string) {
  const node = container.querySelector<HTMLInputElement | HTMLTextAreaElement>(
    selector,
  )!;
  await act(async () => {
    const proto =
      node.tagName === "TEXTAREA"
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(node, value);
    node.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
it("公开样例零网络展示、导出与分支选择，发送按钮禁用", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  await render();
  expect(container.textContent).toContain("跨模型接续 · 公开样例");
  expect(button("发送并保存").disabled).toBe(true);
  expect(button("下载Knowledge JSON")).toBeTruthy();
  expect(button("下载聊天 Markdown")).toBeTruthy();
  const select = [...container.querySelectorAll("select")].find((s) =>
    s.parentElement?.textContent?.includes("继续的分支"),
  )!;
  await act(async () => {
    select.value = sampleSession().messages[0]!.id;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  expect(container.querySelectorAll("article")).toHaveLength(1);
  expect(fetch).not.toHaveBeenCalled();
});
it("公开会话新建与标题保存跨挂载保留，模型密钥输入禁用", async () => {
  vi.stubGlobal("fetch", vi.fn());
  await render();
  await act(async () => button("新建会话").click());
  await input("section input", "测试会话 中文");
  await act(async () => button("保存标题").click());
  await act(async () => root.unmount());
  root = createRoot(container);
  await render();
  expect(container.textContent).toContain("测试会话 中文");
  expect(
    container
      .querySelector<HTMLInputElement>('input[type="password"]')!
      .closest("fieldset")!.disabled,
  ).toBe(true);
});
it("非法入口与公开 live 阻断，重复参数不自动修正", () => {
  for (const hash of [
    "#chat?mode=sample&mode=live",
    "#chat?mode=sample&key=private",
    "#chat/private",
  ])
    expect(parseHashRoute(hash)).toMatchObject({
      view: "chat",
      kind: "invalid",
    });
  expect(previewRouteAllowed(parseHashRoute("#chat?mode=live"), true)).toBe(
    false,
  );
  expect(previewRouteAllowed(parseHashRoute("#chat?mode=sample"), true)).toBe(
    true,
  );
});
it("循环与缺父节点被拒绝，JSON 样例导入保留原始记录", async () => {
  const s = sampleSession();
  const invalid = structuredClone(s);
  invalid.messages[0]!.parentId = invalid.messages[1]!.id;
  expect(() => validateSession(invalid)).toThrow("chat_tree_invalid");
  const client = new ChatClient(true),
    signal = new AbortController().signal;
  const imported = {
    ...s,
    id: crypto.randomUUID(),
    title: "导入的会话",
    source: {
      format: "workbench",
      raw: { attachments: [{ id: "original-file" }] },
    },
  };
  await client.import("workbench", imported, sampleCapability, signal);
  expect((await client.get(imported.id, signal)).source).toEqual(
    imported.source,
  );
  await expect(
    client.import("claude", {}, sampleCapability, signal),
  ).rejects.toThrow("chat_sample_import_workbench_only");
});
function mockLive(enabled = true) {
  const s = {
    ...sampleSession(),
    libraryId: "a".repeat(64),
    requests: [],
    warnings: [],
  };
  const cap = { ...sampleCapability, libraryId: s.libraryId, enabled };
  vi.spyOn(ChatClient.prototype, "capability").mockResolvedValue(cap);
  vi.spyOn(ChatClient.prototype, "list").mockResolvedValue({
    items: [s],
    total: 1,
    offset: 0,
  });
  vi.spyOn(ChatClient.prototype, "get").mockResolvedValue(s);
  return { s, cap };
}
it("本机发送保留分支和手动模型；下一轮可选自动路由及失败回退", async () => {
  const { s } = mockLive();
  const send = vi
    .spyOn(ChatClient.prototype, "send")
    .mockImplementation(async (_s, r) => ({
      ...s,
      revision: 3,
      requests: [
        {
          id: r.id,
          status: "completed",
          error: null,
          mode: r.mode,
          category: "code",
          reason: "任务类别 code",
          userMessageId: s.messages[0]!.id,
          attempts: [
            {
              modelId: "sample-code",
              provider: "anthropic",
              model: "test",
              status: "completed",
              error: null,
              durationMs: 10,
              inputChars: 20,
            },
          ],
        },
      ],
    }));
  await render(false);
  await input("textarea", "用 Python 写代码");
  const way = [...container.querySelectorAll("select")].find((s) =>
    s.parentElement?.textContent?.includes("选择方式"),
  )!;
  await act(async () => {
    way.value = "auto";
    way.dispatchEvent(new Event("change", { bubbles: true }));
  });
  const fallback = [
    ...container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
  ].find((e) => e.parentElement?.textContent?.includes("允许失败回退"))!;
  await act(async () => fallback.click());
  await act(async () =>
    container
      .querySelector("form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
  );
  expect(send.mock.calls[0]![1]).toMatchObject({
    mode: "auto",
    fallback: true,
    text: "用 Python 写代码",
    parentId: s.activeLeafId,
  });
  expect(container.textContent).toContain("任务类别 code");
  expect(container.textContent).toContain("本轮回复已保存");
});
it("发送结果未确认保留消息与请求 ID，重发使用同一请求", async () => {
  const { s } = mockLive();
  const send = vi
    .spyOn(ChatClient.prototype, "send")
    .mockRejectedValueOnce(Error("chat_http_504"))
    .mockResolvedValue({ ...s, revision: 3 });
  await render(false);
  await input("textarea", "保留我的消息");
  await act(async () =>
    container
      .querySelector("form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
  );
  expect(container.querySelector("textarea")!.value).toBe("保留我的消息");
  expect(container.textContent).toContain("chat_http_504");
  await act(async () => button("重发同一请求").click());
  expect(send.mock.calls[1]![1]).toEqual(send.mock.calls[0]![1]);
});
it("只读服务能读取但不能新建或发送，失败记录不会显示为成功", async () => {
  mockLive(false);
  await render(false);
  expect(button("新建会话").disabled).toBe(true);
  expect(button("发送并保存").disabled).toBe(true);
  expect(container.textContent).toContain("服务当前只读");
});
it("样例保存失败不产生内存中的未保存会话，损坏存储明确显示错误", async () => {
  const client = new ChatClient(true),
    signal = new AbortController().signal;
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw Error("quota");
  });
  await expect(
    client.create("失败会话", sampleCapability, signal),
  ).rejects.toThrow("chat_sample_storage_unavailable");
  expect((await client.list(signal)).total).toBe(1);
  vi.restoreAllMocks();
  localStorage.setItem("knowledge-chat-samples:v1", "broken");
  await expect(new ChatClient(true).capability(signal)).rejects.toThrow(
    "chat_sample_storage_invalid",
  );
});
