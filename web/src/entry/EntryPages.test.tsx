// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EntryPages } from "./EntryPages";

let root: Root | undefined;
const globals = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
let previous: boolean | undefined;
beforeEach(() => { previous = globals.IS_REACT_ACT_ENVIRONMENT; globals.IS_REACT_ACT_ENVIRONMENT = true; });
afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.innerHTML = "";
  globals.IS_REACT_ACT_ENVIRONMENT = previous;
  vi.unstubAllGlobals();
});
async function render(preview: boolean) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root!.render(createElement(EntryPages, { page: "connection", preview })));
  return container;
}
const ready = { state: "ready", backendVersion: "0.1.0", serviceOrigin: "http://127.0.0.1:8000", checkedAt: "2026-11-30T12:00:00Z" };
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });

describe("服务连接页面", () => {
  it("公开预览不访问本机服务且不提供检查按钮", async () => {
    const transport = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", transport);
    const container = await render(true);
    expect(container.textContent).toContain("样例体验，无需连接");
    expect(transport).not.toHaveBeenCalled();
    expect(container.querySelector("button")).toBeNull();
    expect(container.textContent).toContain("不检查访问者电脑");
    expect(container.textContent).toContain("未验证");
  });
  it("服务连接后可以进入真实工作台，断开后重新检查会移除成功入口", async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValueOnce(json(ready)).mockRejectedValueOnce(new Error("network"));
    vi.stubGlobal("fetch", transport);
    const container = await render(false);
    expect(container.textContent).toContain("本机服务已连接");
    expect(container.querySelector("a[href='#lifecycle/jobs']")).not.toBeNull();
    const button = container.querySelector("button")!;
    await act(async () => { button.click(); });
    expect(container.textContent).toContain("暂时无法连接服务");
    expect(container.querySelector("a[href='#lifecycle/jobs']")).toBeNull();
    expect(transport.mock.calls.every(([path]) => path === "/__workbench/status")).toBe(true);
  });
  it("读取未授权显示可操作提示，不能把健康成功当作管理就绪", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(json({ ...ready, state: "unauthorized" })));
    const container = await render(false);
    expect(container.textContent).toContain("服务可达，读取需要授权");
    expect(container.querySelector("a[href='#lifecycle/jobs']")).toBeNull();
  });
  it("服务可读但检索不可用时如实呈现，外部 Python 不被推断为可用", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(json({ ...ready, capabilities: { managementRead: "available", lexicalContext: "unavailable" }, runtime: null })));
    const container = await render(false);
    const section = container.querySelector("section[aria-label='运行环境诊断']")!;
    expect(section.textContent).toContain("不可用");
    expect(section.textContent).toContain("外部服务的运行时未检测");
    expect(section.textContent).toContain("未验证");
  });
});
