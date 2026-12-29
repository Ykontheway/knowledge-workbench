// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { SearchPage } from "./SearchPage";
import { sampleSearch, sampleQueries } from "./sample";
import { validateQuery, validateSearch } from "./contracts";
import { searchLive } from "./client";
import { parseSearchRoute } from "./route";

const sample = sampleSearch(sampleQueries[0]!);
const library = { ...sample.library, id: "a".repeat(64), mode: "live" as const, databasePath: "中文 资料库.db" };
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
const packet = (query = "knowledge") => ({ ...sample, query, library });
function transportFor(post: (options?: RequestInit) => Promise<Response> = async () => json(packet())) {
  return vi.fn<typeof fetch>(async (input, options) => {
    if (String(input) === "/__workbench/status") return json({ state: "ready", backendVersion: "0.1.0", serviceOrigin: "http://127.0.0.1:8000", checkedAt: "2026-12-04T00:00:00Z" });
    if (options?.method === "POST") return post(options);
    return json({ schemaVersion: 1, resource: "sources", library, limit: 1, offset: 0, sourceId: null, total: 2,
      items: [{ id: sample.hits[0]!.sourceId, title: "资料", uri: "资料.md", kind: "file", createdAt: sample.evaluatedAt, versionCount: 1 }] });
  });
}
let root: Root, container: HTMLDivElement;
const globals = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
beforeEach(() => { globals.IS_REACT_ACT_ENVIRONMENT = true; container = document.createElement("div"); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; vi.unstubAllGlobals(); });
async function render(mode: "sample" | "live", preview = false) { await act(async () => root.render(createElement(SearchPage, { route: { view: "search", kind: "browse", mode }, preview }))); }
function button(label: string) { return [...container.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent === label)!; }
async function input(value = "knowledge") { await act(async () => { const el = container.querySelector<HTMLInputElement>("input")!; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value); el.dispatchEvent(new Event("input", { bubbles: true })); }); }
async function submit(label = "开始检索") { await act(async () => button(label).click()); }

describe("D6 知识检索", () => {
  it("样例读取真实固定查询，命中与无结果状态可区分且没有网络", async () => {
    const transport = vi.fn<typeof fetch>(); vi.stubGlobal("fetch", transport); await render("sample", true);
    await submit("查看预置检索结果"); expect(container.textContent).toContain("返回 2 条");
    expect(container.querySelector("pre")?.textContent).toBe(sample.hits[0]!.excerpt);
    await act(async () => { const el = container.querySelector<HTMLSelectElement>("select")!; el.value = sampleQueries[3]!; el.dispatchEvent(new Event("change", { bubbles: true })); });
    await submit("查看预置检索结果"); expect(container.textContent).toContain("未找到匹配的当前生效知识");
    expect(container.querySelector("input")).toBeNull(); expect(transport).not.toHaveBeenCalled();
  });
  it("本机使用绑定资料库 POST，显示服务确认结果且不携带浏览器凭据", async () => {
    const transport = transportFor(); vi.stubGlobal("fetch", transport); await render("live"); await input(); await submit();
    expect(container.textContent).toContain("中文 资料库.db"); expect(container.querySelector("pre")?.textContent).toBe(sample.hits[0]!.excerpt);
    const posted = transport.mock.calls.find(([, options]) => options?.method === "POST")!;
    expect(posted[0]).toBe("/v1/workbench/search"); expect(posted[1]).toMatchObject({ credentials: "omit", redirect: "error", body: '{"query":"knowledge"}' });
    expect(new Headers(posted[1]?.headers).get("X-Knowledge-Library")).toBe(library.id);
    expect(new Headers(posted[1]?.headers).has("Authorization")).toBe(false);
  });
  it("查询失败不显示无结果或旧结果；一次提交没有自动重试", async () => {
    const transport = transportFor(async () => json({}, 503)); vi.stubGlobal("fetch", transport);
    await render("live"); await input(); await submit();
    expect(container.querySelector("[role=alert]")?.textContent).toContain("查询未完成");
    expect(container.querySelector("[aria-label='检索结果']")).toBeNull(); expect(container.textContent).not.toContain("未找到匹配");
    expect(transport.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1);
  });
  it("处理中禁止重复提交，取消查询后晚到响应不重新显示", async () => {
    let finish: (value: Response) => void = () => {}; const pending = new Promise<Response>(resolve => finish = resolve);
    vi.stubGlobal("fetch", transportFor(async () => pending)); await render("live"); await input();
    await submit(); expect(button("正在读取结果…").disabled).toBe(true); await submit("取消查询");
    await act(async () => finish(json(packet()))); expect(container.textContent).toContain("查询已取消");
    expect(container.querySelector("[aria-label='检索结果']")).toBeNull();
  });
  it("切换模式取消请求，旧本机结果不覆盖公开样例", async () => {
    let finish: (value: Response) => void = () => {}; const pending = new Promise<Response>(resolve => finish = resolve);
    vi.stubGlobal("fetch", transportFor(async () => pending)); await render("live"); await input(); await submit(); await render("sample");
    await act(async () => finish(json(packet()))); expect(container.textContent).not.toContain("中文 资料库.db");
    expect(container.textContent).toContain("预置查询回放");
  });
  it("空查询阻断网络；公开模式即使直接调用也不检索本机", async () => {
    const transport = transportFor(); vi.stubGlobal("fetch", transport); await render("live"); await input(" "); await submit();
    expect(container.textContent).toContain("请输入 1—2000"); expect(transport.mock.calls.some(([, options]) => options?.method === "POST")).toBe(false);
    await expect(searchLive("knowledge", library, true, new AbortController().signal)).rejects.toThrow("search_live_disabled");
    await render("live", true); expect(container.querySelector("input")).toBeNull();
  });
  it("严格核对查询、资料库、active、有限分值和响应数量", () => {
    for (const value of [{ ...packet(), query: "wrong" }, { ...packet(), scope: "all" }, { ...packet(), library: { ...library, id: "b".repeat(64) } },
      { ...packet(), hits: [{ ...sample.hits[0]!, status: "stale" }] }, { ...packet(), hits: [{ ...sample.hits[0]!, score: Infinity }] },
      { ...packet(), hits: Array.from({ length: 6 }, () => sample.hits[0]) }]) expect(() => validateSearch(value, "knowledge", "live", library.id)).toThrow();
    for (const value of ["", " ", "a".repeat(2001), "x\n"]) expect(() => validateQuery(value)).toThrow();
    for (const route of ["#search?mode=live&query=private", "#search?mode=live&mode=sample", "#search/foo", "#search?mode=other"]) expect(parseSearchRoute(route).kind).toBe("invalid");
  });
});
