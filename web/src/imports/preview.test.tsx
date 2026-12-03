// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { it, expect, vi } from "vitest";
vi.mock("../preview", async () => ({ ...await vi.importActual<typeof import("../preview")>("../preview"), isReplayPreview: () => true }));
import App from "../App";
it("公开导入演示可进入资料库，live 深链接阻断且无上传", async () => {
  const globals = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const old = globals.IS_REACT_ACT_ENVIRONMENT; globals.IS_REACT_ACT_ENVIRONMENT = true;
  const transport = vi.fn<typeof fetch>(); vi.stubGlobal("fetch", transport);
  const container = document.createElement("div"); document.body.append(container); const root = createRoot(container);
  try {
    window.history.replaceState(null, "", "#import?mode=sample");
    await act(async () => root.render(createElement(App)));
    const buttons = () => [...container.querySelectorAll<HTMLButtonElement>("main button")];
    await act(async () => { buttons().find(b => b.textContent === "演示单项重试")!.click(); await new Promise(r => setTimeout(r, 300)); });
    expect(container.querySelector("[aria-label='导入记录']")?.textContent).toContain("演示 · 成功");
    await act(async () => buttons().find(b => b.textContent === "重置演示记录")!.click());
    expect(container.querySelector("[aria-label='导入记录']")?.textContent).toContain("演示 · 失败");
    await act(async () => buttons().find(b => b.textContent === "deployment-guide.md")!.click());
    await act(async () => buttons().find(b => b.textContent === "查看样例导入结果")!.click());
    const link = container.querySelector<HTMLAnchorElement>("[aria-label='导入结果'] a")!;
    await act(async () => link.click());
    for (let i = 0; i < 3; i++) await act(async () => { await new Promise(r => setTimeout(r, 0)); });
    expect(container.querySelector("main")?.textContent).toContain("共 3 项");
    await act(async () => { window.location.hash = "#import?mode=live"; });
    for (let i = 0; i < 3; i++) await act(async () => { await new Promise(r => setTimeout(r, 0)); });
    expect(container.textContent).toContain("此入口不在预览范围"); expect(container.querySelector("input[type=file]")).toBeNull(); expect(transport).not.toHaveBeenCalled();
  } finally { await act(async () => root.unmount()); container.remove(); globals.IS_REACT_ACT_ENVIRONMENT = old; vi.unstubAllGlobals(); }
});
