// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import raw from "./sample.generated.json";
import { sampleQueries, sampleSearch } from "./sample";
vi.mock("../preview", async () => ({ ...await vi.importActual<typeof import("../preview")>("../preview"), isReplayPreview: () => true }));
import App from "../App";
let root: Root, container: HTMLDivElement;
beforeEach(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; container = document.createElement("div"); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; vi.unstubAllGlobals(); });
describe("D6 公开预览", () => {
  it("生成回放绑定同一快照，每条命中仅来自 head 的 active 单元", () => {
    expect(raw.snapshotSha256).toBe(createHash("sha256").update(readFileSync(new NodeURL("../../../demo/snapshot.json", import.meta.url))).digest("hex"));
    expect(sampleQueries.map(query => sampleSearch(query).hits.length)).toEqual([2, 2, 1, 0]);
  });
  it("实际 App 路由提供检索与来源跳转，不发本机请求", async () => {
    const transport = vi.fn<typeof fetch>(); vi.stubGlobal("fetch", transport); window.history.replaceState(null, "", "#search?mode=sample");
    await act(async () => root.render(createElement(App))); await act(async () => { [...container.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent === "查看预置检索结果")!.click(); });
    expect(container.querySelector("pre")).not.toBeNull(); expect(container.querySelector("a[href*='tab=documents&source=']")).not.toBeNull();
    expect(transport).not.toHaveBeenCalled();
  });
  it("本机深链接阻断，未知参数不允许携带个人查询", async () => {
    const transport = vi.fn<typeof fetch>(); vi.stubGlobal("fetch", transport); window.history.replaceState(null, "", "#search?mode=live");
    await act(async () => root.render(createElement(App))); expect(container.textContent).toContain("此预览仅开放静态回放");
    expect(container.querySelector("input")).toBeNull(); expect(transport).not.toHaveBeenCalled();
  });
});
