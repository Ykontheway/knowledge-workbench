// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { DesktopGuide } from "./DesktopGuide";
describe("公开桌面向导", () => {
  it("仅解释本机能力和稳定路径，mac/windows切换不访问本机", async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    const container = document.createElement("div"), root = createRoot(container);
    await act(async () => root.render(<DesktopGuide sample />));
    expect(container.textContent).toContain("不选择本机文件"); expect(container.textContent).toContain("--mcp-installed");
    const select = container.querySelector("select")!;
    await act(async () => { select.value = "windows"; select.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(container.textContent).toContain("knowledge-runtime.exe"); expect(fetcher).not.toHaveBeenCalled();
    await act(async () => root.unmount()); vi.unstubAllGlobals();
  });
});
