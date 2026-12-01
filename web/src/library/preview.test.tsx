// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../preview", async () => ({ ...await vi.importActual<typeof import("../preview")>("../preview"), isReplayPreview: () => true }));
import App from "../App";

let root: Root, container: HTMLDivElement;
const globals = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
let previous: boolean | undefined;
beforeEach(() => { previous = globals.IS_REACT_ACT_ENVIRONMENT; globals.IS_REACT_ACT_ENVIRONMENT = true; container = document.createElement("div"); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; globals.IS_REACT_ACT_ENVIRONMENT = previous; vi.unstubAllGlobals(); });
async function settle() { for (let i = 0; i < 3; i++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); }); }
async function mount(hash: string) { window.history.replaceState(null, "", hash); await act(async () => root.render(createElement(App))); await settle(); }

describe("公开资料库的真实路由交互", () => {
  it("文档翻页与浏览器后退恢复页码，始终无本机网络", async () => {
    const transport = vi.fn<typeof fetch>(); vi.stubGlobal("fetch", transport);
    await mount("#library?mode=sample&tab=documents&limit=2");
    expect(container.querySelector("main")?.textContent).toContain("当前 1—2 项");
    const firstIds = [...container.querySelectorAll("tbody dd")].map(node => node.textContent);
    const next = [...container.querySelectorAll<HTMLAnchorElement>("main a")].find(node => node.textContent === "下一页")!;
    await act(async () => next.click()); await settle();
    expect(window.location.hash).toContain("offset=2"); expect(container.querySelector("main")?.textContent).toContain("当前 3—4 项");
    expect([...container.querySelectorAll("tbody dd")].map(node => node.textContent)).not.toEqual(firstIds);
    await act(async () => window.history.back()); await settle();
    expect(container.querySelector("main")?.textContent).toContain("当前 1—2 项");
    expect(transport).not.toHaveBeenCalled();
  });
  it("来源链接筛选对应文档，页内可展开原文与版本标识", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>());
    await mount("#library?mode=sample");
    const link = container.querySelector<HTMLAnchorElement>("tbody a")!;
    await act(async () => link.click()); await settle();
    expect(window.location.hash).toContain("source=");
    expect(container.querySelector("main")?.textContent).toContain("共 3 项");
    const details = container.querySelector<HTMLDetailsElement>("tbody details")!;
    details.open = true;
    expect(details.textContent).toContain("SHA-256");
    expect(details.querySelector("pre")?.textContent).toContain("服务部署手册");
    expect(container.querySelector("a[href^='#lifecycle']")).toBeNull();
  });
  it("公开构建中的本机深链接被阻断且不发出请求", async () => {
    const transport = vi.fn<typeof fetch>(); vi.stubGlobal("fetch", transport);
    await mount("#library?mode=live");
    expect(container.textContent).toContain("此入口不在预览范围");
    expect(container.querySelector("table")).toBeNull();
    expect(transport).not.toHaveBeenCalled();
  });
});
