import { afterEach, expect, it, vi } from "vitest";
import { taskCapability, taskRequest } from "./client";
import { initialTasks, SAMPLE_LIBRARY } from "./sample";
import { validateTask } from "./contracts";
const cap = { schemaVersion: 1 as const, enabled: true, libraryId: SAMPLE_LIBRARY };
const first = { ...initialTasks()[0]!, indexStatus: "indexed" as const, document: { id: "01300000-0000-4000-8000-000000000005", sourceId: "01300000-0000-4000-8000-000000000006", checksum: "b".repeat(64), unitCount: 1 } };
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
it("公开及未授权写入在网络前被阻止", async () => {
 const transport = vi.fn<typeof fetch>(); vi.stubGlobal("fetch", transport);
 await expect(taskCapability(true, AbortSignal.timeout(1000))).rejects.toThrow("task_live_disabled");
 await expect(taskRequest("list", cap, true, AbortSignal.timeout(1000))).rejects.toThrow("task_live_disabled");
 await expect(taskRequest("save", { ...cap, enabled: false }, false, AbortSignal.timeout(1000), first.id, 0, first)).rejects.toThrow("task_disabled");
 expect(transport).not.toHaveBeenCalled();
});
it("读列表和保存绑定资料库、版本和原样内容，响应错 ID 不能采纳", async () => {
 const content = { title: first.title, body: first.body, state: first.state };
 const transport = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ schemaVersion: 1, libraryId: cap.libraryId, total: 1, offset: 0, items: [first] })).mockResolvedValueOnce(json(first)).mockResolvedValueOnce(json({ ...first, id: first.document.id })); vi.stubGlobal("fetch", transport);
 const page = await taskRequest("list", cap, false, AbortSignal.timeout(1000)); expect("items" in page && page.items).toHaveLength(1);
 await expect(taskRequest("save", cap, false, AbortSignal.timeout(1000), first.id, 0, content)).resolves.toEqual(first);
 const options = transport.mock.calls[1]![1]!; expect(options.body).toBe(JSON.stringify(content)); expect(options.headers).toEqual({ "Content-Type": "application/json", "X-Knowledge-Intent": "task-save", "X-Knowledge-Library": cap.libraryId });
 await expect(taskRequest("get", cap, false, AbortSignal.timeout(1000), first.id)).rejects.toThrow("task_response_invalid");
});
it("库变更、假成功文档、非法状态和超限响应被拒绝", async () => {
 for (const changed of [{ libraryId: "a".repeat(64) }, { document: null }, { state: "delete" }, { body: "x".repeat(16001) }, { document: { ...first.document, checksum: "bad" } }]) expect(() => validateTask({ ...first, ...changed }, cap.libraryId)).toThrow();
 const transport = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ ...first, body: "a".repeat(270000) })); vi.stubGlobal("fetch", transport);
 await expect(taskRequest("get", cap, false, AbortSignal.timeout(1000), first.id)).rejects.toThrow();
});
it("能力检查须先确认服务就绪，未知 HTTP 错误不被当作空列表", async () => {
 const transport = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ state: "ready", checkedAt: new Date().toISOString(), backendVersion: "0.1.0", serviceOrigin: "http://127.0.0.1:8765" })).mockResolvedValueOnce(json(cap)).mockResolvedValueOnce(json({ error: "failed" }, 503)); vi.stubGlobal("fetch", transport);
 expect(await taskCapability(false, AbortSignal.timeout(1000))).toEqual(cap);
 await expect(taskRequest("list", cap, false, AbortSignal.timeout(1000))).rejects.toThrow("task_http_503");
});
