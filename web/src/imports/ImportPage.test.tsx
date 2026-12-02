// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { ImportPage } from "./ImportPage";
import { sampleCapability, sampleResult, uploadFile } from "./client";
import { validImportFilename, validateImportResult } from "./contracts";
import { parseImportRoute } from "./route";
const ready = { state: "ready", backendVersion: "0.1.0", serviceOrigin: "http://127.0.0.1:8000", checkedAt: "2026-12-02T00:00:00Z" };
const capability = { ...sampleCapability(), enabled: true, library: { ...sampleCapability().library, id: "a".repeat(64), mode: "live" as const, databasePath: "本机资料库.db" } };
const file = () => new File(["knowledge 中文"], "中文 空格.md");
const result = () => ({ ...sampleResult("deployment-guide.md"), filename: file().name, bytes: file().size, library: capability.library });
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });
let root: Root, container: HTMLDivElement;
const globals = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
beforeEach(() => { globals.IS_REACT_ACT_ENVIRONMENT = true; container = document.createElement("div"); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; vi.unstubAllGlobals(); });
async function render(mode: "sample" | "live", preview = false) { await act(async () => root.render(createElement(ImportPage, { route: { view: "import", kind: "browse", mode }, preview }))); }
function button(name: string) { return [...container.querySelectorAll<HTMLButtonElement>("button")].find(b => b.textContent === name)!; }
async function select(value = file()) { await act(async () => { const input = container.querySelector<HTMLInputElement>("input")!; Object.defineProperty(input, "files", { configurable: true, value: [value] }); input.dispatchEvent(new Event("change", { bubbles: true })); }); }
describe("D4 文件选择与真实结果", () => {
  it("样例演示只读固定快照，没有个人文件选择或网络调用", async () => {
    const transport = vi.fn<typeof fetch>(); vi.stubGlobal("fetch", transport); await render("sample", true);
    expect(container.querySelector("input[type=file]")).toBeNull();
    await act(async () => button("deployment-guide.md").click()); await act(async () => button("查看样例导入结果").click());
    expect(container.textContent).toContain("样例结果 · 已保存版本"); expect(container.textContent).toContain("以下内容来自固定公开快照");
    expect(container.querySelector("a[href*='tab=documents&source=']")).not.toBeNull(); expect(transport).not.toHaveBeenCalled();
  });
  it("文件上传后以服务确认的 ID 和数量展示结果", async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValueOnce(json(ready)).mockResolvedValueOnce(json(capability)).mockResolvedValueOnce(json(result()));
    vi.stubGlobal("fetch", transport); await render("live"); await select(); await act(async () => button("开始导入").click());
    expect(container.textContent).toContain("已读取已有版本"); expect(container.textContent).toContain(result().document.id);
    expect(transport.mock.calls[2]?.[1]?.body).toBeInstanceOf(File);
    expect(transport.mock.calls[2]?.[0]).toContain("filename=%E4%B8%AD");
    expect(JSON.stringify(transport.mock.calls)).not.toContain("Authorization");
    await select(new File(["text"], "不支持.pdf")); expect(container.querySelector("[aria-label='导入结果']")).toBeNull();
    expect(container.textContent).toContain("请选择文件名有效");
  });
  it("默认关闭导入，文件选择与提交禁用", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValueOnce(json(ready)).mockResolvedValueOnce(json({ ...capability, enabled: false })));
    await render("live"); expect(container.querySelector<HTMLInputElement>("input")?.disabled).toBe(true);
    expect(button("开始导入").disabled).toBe(true); expect(container.textContent).toContain("此服务尚未开启文件导入");
  });
  it("处理中禁止重复提交；切换模式后晚到结果不覆盖样例", async () => {
    let finish: (r: Response) => void = () => {};
    const pending = new Promise<Response>(resolve => finish = resolve);
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValueOnce(json(ready)).mockResolvedValueOnce(json(capability)).mockReturnValueOnce(pending));
    await render("live"); await select(); await act(async () => button("开始导入").click());
    expect(button("正在上传并导入…").disabled).toBe(true); await render("sample");
    await act(async () => finish(json(result()))); expect(container.textContent).not.toContain("本机资料库.db"); expect(container.textContent).toContain("公开样例 · 导入演示");
  });
  it("服务失败不显示成功，不自动重试写请求", async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValueOnce(json(ready)).mockResolvedValueOnce(json(capability)).mockResolvedValueOnce(json({}, 503));
    vi.stubGlobal("fetch", transport); await render("live"); await select(); await act(async () => button("开始导入").click());
    expect(container.textContent).toContain("导入结果尚未确认"); expect(container.querySelector("[aria-label='导入结果']")).toBeNull(); expect(transport).toHaveBeenCalledTimes(3);
  });
  it("公开构建即使直接调用也不上传；路由和响应严格检查", async () => {
    const transport = vi.fn<typeof fetch>(); vi.stubGlobal("fetch", transport);
    await expect(uploadFile(file(), capability, true, new AbortController().signal)).rejects.toThrow("import_live_disabled");
    await render("live", true); expect(container.querySelector("input")).toBeNull(); expect(transport).not.toHaveBeenCalled();
    expect(parseImportRoute("#import?mode=live&database=x").kind).toBe("invalid");
    expect(validImportFilename("CON.txt")).toBe(false); expect(validImportFilename("../a.md")).toBe(false);
    expect(() => validateImportResult({ ...result(), library: { ...capability.library, id: "b".repeat(64) } }, capability.library.id, file().name, "live")).toThrow();
  });
});
