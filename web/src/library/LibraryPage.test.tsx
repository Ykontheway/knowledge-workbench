// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LibraryPage } from "./LibraryPage";
import { sampleLibraryPage } from "./sample";
import type { LibraryBrowseRoute } from "./route";

const sample: LibraryBrowseRoute = { view: "library", kind: "browse", mode: "sample", resource: "sources", limit: 20, offset: 0 };
const live = { ...sample, mode: "live" as const };
const ready = { state: "ready", backendVersion: "0.1.0", serviceOrigin: "http://127.0.0.1:8000", checkedAt: "2026-12-01T00:00:00Z" };
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
function livePage(empty = false) {
  const data = sampleLibraryPage(sample);
  return { ...data, library: { ...data.library, id: "a".repeat(64), mode: "live", label: "本机库", databasePath: "本机资料/knowledge.db", sourceCount: empty ? 0 : data.library.sourceCount, documentCount: empty ? 0 : data.library.documentCount }, items: empty ? [] : data.items, total: empty ? 0 : data.total };
}
let root: Root, container: HTMLDivElement;
const globals = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
let previous: boolean | undefined;
beforeEach(() => { previous = globals.IS_REACT_ACT_ENVIRONMENT; globals.IS_REACT_ACT_ENVIRONMENT = true; container = document.createElement("div"); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; globals.IS_REACT_ACT_ENVIRONMENT = previous; vi.unstubAllGlobals(); });
async function render(route = sample, preview = false) { await act(async () => root.render(createElement(LibraryPage, { route, preview }))); }

describe("资料库读取与模式切换", () => {
  it("公开样例明确标识且完全不访问本机服务", async () => {
    const transport = vi.fn<typeof fetch>(); vi.stubGlobal("fetch", transport);
    await render(sample, true);
    expect(container.textContent).toContain("公开样例 · 固定快照");
    expect(container.textContent).toContain("2 个来源 · 4 个文档版本");
    expect(container.querySelector("a[href*='mode=live']")).toBeNull();
    expect(transport).not.toHaveBeenCalled();
  });
  it("真实空库显示读取成功的空态，不补入样例", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValueOnce(json(ready)).mockResolvedValueOnce(json(livePage(true))));
    await render(live);
    expect(container.textContent).toContain("资料库中暂无资料");
    expect(container.textContent).toContain("当前读取成功，列表为空");
    expect(container.textContent).toContain("本机资料/knowledge.db");
    expect(container.querySelectorAll("tbody tr")).toHaveLength(0);
  });
  it("失败时不展示样例或旧成功数据，重试能恢复", async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValueOnce(json(ready)).mockResolvedValueOnce(json(livePage()))
      .mockResolvedValueOnce(json(ready)).mockResolvedValueOnce(json({}, 503))
      .mockResolvedValueOnce(json(ready)).mockResolvedValueOnce(json(livePage()));
    vi.stubGlobal("fetch", transport);
    await render(live); expect(container.querySelectorAll("tbody tr")).toHaveLength(2);
    await act(async () => { container.querySelector<HTMLButtonElement>("button")!.click(); });
    expect(container.textContent).toContain("资料库读取失败");
    expect(container.querySelectorAll("tbody tr")).toHaveLength(0);
    expect(container.textContent).not.toContain("本机资料/knowledge.db");
    await act(async () => { container.querySelector<HTMLButtonElement>("[role='alert'] button")!.click(); });
    expect(container.querySelectorAll("tbody tr")).toHaveLength(2);
  });
  it("本机响应晚于模式切换时，不能覆盖公开样例", async () => {
    let finish: (response: Response) => void = () => {};
    const late = new Promise<Response>(resolve => { finish = resolve; });
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValueOnce(json(ready)).mockImplementationOnce(() => late));
    await render(live); expect(container.textContent).toContain("正在读取本机资料库");
    await render(sample); expect(container.textContent).toContain("Knowledge 公开样例");
    await act(async () => { finish(json(livePage())); });
    expect(container.textContent).toContain("Knowledge 公开样例");
    expect(container.textContent).not.toContain("本机资料/knowledge.db");
  });
  it("管理连接未授权时，不继续请求资料列表", async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValue(json({ ...ready, state: "unauthorized" }));
    vi.stubGlobal("fetch", transport); await render(live);
    expect(container.textContent).toContain("资料库读取未获授权");
    expect(transport).toHaveBeenCalledTimes(1);
  });
});
