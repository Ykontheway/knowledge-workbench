// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { webcrypto } from "node:crypto";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { initialTasks, SAMPLE_LIBRARY } from "./sample";
import { TaskPage } from "./TaskPage";
import { taskCapability, taskRequest } from "./client";
vi.mock("./client", async () => ({ ...await vi.importActual<typeof import("./client")>("./client"), taskCapability: vi.fn(), taskRequest: vi.fn() }));
let container: HTMLDivElement, root: ReturnType<typeof createRoot>;
const item = { ...initialTasks()[0]!, indexStatus: "failed" as const, error: "import_busy" };
const cap = { schemaVersion: 1 as const, enabled: true, libraryId: SAMPLE_LIBRARY };
beforeEach(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; vi.stubGlobal("crypto", webcrypto); container = document.createElement("div"); document.body.append(container); root = createRoot(container); vi.mocked(taskCapability).mockResolvedValue(cap); vi.mocked(taskRequest).mockImplementation(async action => action === "list" ? { schemaVersion: 1, libraryId: SAMPLE_LIBRARY, items: [item], total: 1, offset: 0 } : item); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.clearAllMocks(); vi.unstubAllGlobals(); });
const button = (text: string) => [...container.querySelectorAll("button")].find(b => b.textContent === text)!;
async function render() { await act(async () => root.render(createElement(TaskPage, { route: { view: "tasks", kind: "browse", mode: "live" }, preview: false }))); }
async function select() { await act(async () => { ([...container.querySelectorAll("[aria-label='任务列表'] button")].find(b => b.textContent?.includes(item.title)) as HTMLButtonElement).click(); }); }
it("只读宿主可查看任务而保存禁用，索引失败不显示成功文档", async () => {
 vi.mocked(taskCapability).mockResolvedValue({ ...cap, enabled: false }); await render(); await select();
 expect(container.textContent).toContain("只读；使用 --enable-import");
 expect(button("保存文件并加入索引").disabled).toBe(true); expect(button("重新索引此版本").disabled).toBe(true); expect(container.querySelector("a[href^='#document/']")).toBeNull();
});
it("手动索引当前版本成功后才显示真实文档入口", async () => {
 await render(); await select(); expect(container.textContent).toContain("索引未完成");
 vi.mocked(taskRequest).mockImplementation(async action => action === "list" ? { schemaVersion: 1, libraryId: SAMPLE_LIBRARY, items: [item], total: 1, offset: 0 } : { ...item, indexStatus: "indexed", error: null, document: { id: "01300000-0000-4000-8000-000000000005", sourceId: "01300000-0000-4000-8000-000000000006", checksum: "b".repeat(64), unitCount: 1 } });
 await act(async () => button("重新索引此版本").click());
 expect(taskRequest).toHaveBeenCalledWith("index", cap, false, expect.any(AbortSignal), item.id, 1, expect.objectContaining({ title: item.title }));
 expect(container.querySelector("a[href^='#document/']")).not.toBeNull(); expect(container.textContent).toContain("已保存文件并加入索引");
});
it("保存冲突保留草稿，卸载后的迟到结果不影响其他页面", async () => {
 await render(); await select();
 const input = container.querySelector<HTMLInputElement>("[aria-label='任务标题']")!;
 await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "另一个标题"); input.dispatchEvent(new Event("input", { bubbles: true })); });
 vi.mocked(taskRequest).mockRejectedValueOnce(Error("task_http_409")); await act(async () => button("保存文件并加入索引").click());
 expect(input.value).toBe("另一个标题"); expect(container.textContent).toContain("另一会话修改");
 let resolve: ((v: typeof item) => void) | undefined;
 vi.mocked(taskRequest).mockImplementationOnce(() => new Promise(done => { resolve = done; }));
 await act(async () => button("保存文件并加入索引").click());
 const signal = vi.mocked(taskRequest).mock.calls.at(-1)![3]; await act(async () => root.unmount()); expect(signal.aborted).toBe(true);
 root = createRoot(container); await act(async () => { resolve!(item); root.render(createElement("p", null, "另一页面")); }); expect(container.textContent).toBe("另一页面");
});
