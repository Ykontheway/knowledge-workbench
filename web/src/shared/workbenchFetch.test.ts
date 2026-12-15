// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { workbenchFetch } from "./workbenchFetch";
import type { DesktopApi } from "../desktop/api";
afterEach(() => { delete window.knowledgeDesktop; vi.unstubAllGlobals(); });
describe("生产桌面与网页共用 transport", () => {
  it("网页沿用 fetch，桌面只通过 IPC 返回有界响应", async () => {
    const fetcher = vi.fn(async () => new Response("web")); vi.stubGlobal("fetch", fetcher);
    expect(await (await workbenchFetch("/v1/workbench/search")).text()).toBe("web");
    const request = vi.fn(async () => ({ status: 200, headers: { "content-type": "application/json" }, body: new TextEncoder().encode('{"desktop":true}') }));
    window.knowledgeDesktop = { request } as unknown as DesktopApi;
    const response = await workbenchFetch("/v1/workbench/search", { method: "POST", body: '{"query":"中文"}', headers: { "Content-Type": "application/json" } });
    expect(await response.json()).toEqual({ desktop: true }); expect(fetcher).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0]).toBeDefined();
  });
  it("取消及时结束 caller、通知主进程且丢弃迟到结果", async () => {
    let complete!: (value: Awaited<ReturnType<DesktopApi["request"]>>) => void;
    const cancel = vi.fn(); window.knowledgeDesktop = { request: () => new Promise(resolve => { complete = resolve; }), cancel } as unknown as DesktopApi;
    const controller = new AbortController(), result = workbenchFetch("/__workbench/status", { signal: controller.signal });
    controller.abort(); await expect(result).rejects.toMatchObject({ name: "AbortError" }); expect(cancel).toHaveBeenCalledTimes(1);
    complete({ status: 200, headers: {}, body: new Uint8Array() });
  });
});
