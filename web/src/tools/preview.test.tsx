// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("../preview", async () => ({ ...await vi.importActual<typeof import("../preview")>("../preview"), isReplayPreview: () => true }));
import App from "../App";
let container: HTMLDivElement, root: ReturnType<typeof createRoot>;
beforeEach(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; container = document.createElement("div"); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
async function render(hash: string) { window.history.replaceState(null, "", hash); await act(async () => { window.dispatchEvent(new HashChangeEvent("hashchange")); root.render(createElement(App)); }); }
it("公开配置可复制，两种平台切换，诊断禁用且零网络", async () => {
  const network = vi.fn<typeof fetch>(); vi.stubGlobal("fetch", network); const copy = vi.fn().mockResolvedValue(undefined); Object.defineProperty(navigator, "clipboard", { value: { writeText: copy }, configurable: true });
  await render("#tools?mode=sample");
  expect(container.textContent).toContain("实际使用验收均待验证");
  const select = container.querySelector<HTMLSelectElement>("[aria-label='路径平台']")!;
  await act(async () => { select.value = "windows"; select.dispatchEvent(new Event("change", { bubbles: true })); });
  const button = [...container.querySelectorAll("button")].find(b => b.textContent === "复制Cursor 配置")!;
  await act(async () => button.click()); expect(JSON.parse(copy.mock.calls[0]![0]).mcpServers.knowledge.command).toContain("C:\\Knowledge");
  expect([...container.querySelectorAll("button")].find(b => b.textContent === "运行真实 stdio 自检")!.disabled).toBe(true);
  const input = container.querySelector<HTMLInputElement>("[aria-label='数据库绝对路径']")!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "relative.db"); input.dispatchEvent(new Event("input", { bubbles: true })); });
  expect(container.textContent).toContain("绝对路径格式"); expect(container.querySelector("[aria-label='Cursor 配置']")).toBeNull();
  expect(network).not.toHaveBeenCalled();
});
it("公开 live 与包含私人正文的非法入口不读取本机", async () => {
  const network = vi.fn<typeof fetch>(); vi.stubGlobal("fetch", network);
  for (const hash of ["#tools?mode=live", "#tools?mode=sample&body=private"]) { await render(hash); expect(container.querySelector("input")).toBeNull(); }
  expect(network).not.toHaveBeenCalled();
});
