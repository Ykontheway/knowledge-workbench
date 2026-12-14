// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { webcrypto } from "node:crypto";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { initialTasks, readBrowserTasks, saveBrowserTask, TASK_STORAGE_KEY } from "./sample";
vi.mock("../preview", async () => ({ ...await vi.importActual<typeof import("../preview")>("../preview"), isReplayPreview: () => true }));
import App from "../App";
let container: HTMLDivElement, root: ReturnType<typeof createRoot>;
beforeEach(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; localStorage.clear(); vi.stubGlobal("crypto", webcrypto); container = document.createElement("div"); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); localStorage.clear(); });
const button = (text: string) => [...container.querySelectorAll("button")].find(b => b.textContent === text)!;
async function render(hash = "#tasks?mode=sample") { window.history.replaceState(null, "", hash); await act(async () => { window.dispatchEvent(new HashChangeEvent("hashchange")); root.render(createElement(App)); }); }
async function type(label: string, value: string) {
  const input = container.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[aria-label='${label}']`)!;
  await act(async () => { const proto = input.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(input, value); input.dispatchEvent(new Event("input", { bubbles: true })); });
}
it("公开任务可编辑保存，重新挂载保留且重置恢复两项样例，全程零网络", async () => {
  const network = vi.fn<typeof fetch>(); vi.stubGlobal("fetch", network); await render();
  expect(container.textContent).toContain("验证跨工具知识检索");
  await type("任务标题", "合成任务 D13"); await type("工作内容", "知识工作台任务 😀\n正文保留");
  await act(async () => { button("保存至浏览器").click(); });
  expect(container.textContent).toContain("已保存至当前浏览器"); expect(readBrowserTasks()).toHaveLength(3);
  await act(async () => root.unmount()); root = createRoot(container); await render();
  expect(container.textContent).toContain("合成任务 D13");
  const item = [...container.querySelectorAll("[aria-label='任务列表'] button")].find(b => b.textContent?.includes("合成任务 D13")) as HTMLButtonElement;
  await act(async () => item.click());
  expect(container.querySelector<HTMLTextAreaElement>("textarea")!.value).toBe("知识工作台任务 😀\n正文保留");
  await act(async () => { const select = container.querySelector<HTMLSelectElement>("[aria-label='任务状态']")!; select.value = "done"; select.dispatchEvent(new Event("change", { bubbles: true })); });
  await act(async () => button("保存至浏览器").click());
  expect(readBrowserTasks().find(t => t.title === "合成任务 D13")?.revision).toBe(2);
  expect(readBrowserTasks().find(t => t.title === "合成任务 D13")?.state).toBe("done");
  await act(async () => button("重置样例").click()); await act(async () => button("确认重置").click());
  expect(readBrowserTasks()).toEqual(initialTasks()); expect(localStorage.getItem(TASK_STORAGE_KEY)).toBeNull();
  expect(network).not.toHaveBeenCalled(); expect(window.location.hash).toBe("#tasks?mode=sample");
});
it("存储拒绝保留草稿，损坏记录可显式重置", async () => {
  const network = vi.fn<typeof fetch>(); vi.stubGlobal("fetch", network); await render();
  await type("任务标题", "存储失败任务");
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw Error("quota"); });
  await act(async () => button("保存至浏览器").click());
  expect(container.textContent).toContain("编辑内容尚未保存"); expect(container.querySelector<HTMLInputElement>("[aria-label='任务标题']")!.value).toBe("存储失败任务");
  vi.restoreAllMocks(); localStorage.setItem(TASK_STORAGE_KEY, "broken");
  await act(async () => root.unmount()); root = createRoot(container); await render();
  expect(container.textContent).toContain("浏览器任务记录无法读取"); expect(button("保存至浏览器").disabled).toBe(true);
  await act(async () => button("重置样例").click()); await act(async () => button("确认重置").click());
  expect(container.textContent).toContain("验证跨工具知识检索"); expect(network).not.toHaveBeenCalled();
});
it("公开 live、非法参数和携带正文的深链接均被阻断", async () => {
  const network = vi.fn<typeof fetch>(); vi.stubGlobal("fetch", network);
  for (const hash of ["#tasks?mode=live", "#tasks?mode=sample&body=private", "#tasks?mode=sample&mode=live", "#tasks/private"]){
    await render(hash); expect(container.querySelector("textarea")).toBeNull();
  }
  expect(network).not.toHaveBeenCalled();
});
it("另一会话修改任务后旧版本保存被拒绝，现有记录不覆盖", () => {
  const first = initialTasks()[0]!;
  const changed = saveBrowserTask(first.id, first.revision, { title: first.title, body: "其他会话", state: "done" });
  expect(() => saveBrowserTask(first.id, first.revision, { title: first.title, body: "旧会话", state: "doing" })).toThrow("task_http_409");
  expect(readBrowserTasks().find(t => t.id === first.id)).toEqual(changed);
});

it("候选与确认决策、交接多行待办持久化且导出绑定已保存版本", async () => {
  vi.stubGlobal("fetch", vi.fn()); await render();
  await type("任务标题", "D14 决策交接"); await type("候选决策", "保留候选决定");
  await act(async () => button("添加候选决策").click());
  await act(async () => button("确认此决策").click());
  await type("交接摘要", "摘要 ``` 原文"); await type("交接待办", "第一项\n");
  expect(container.querySelector<HTMLTextAreaElement>("[aria-label='交接待办']")!.value).toBe("第一项\n");
  expect(button("保存至浏览器").disabled).toBe(true);
  await type("交接待办", "第一项\n第二项"); await act(async () => button("保存至浏览器").click());
  const item = readBrowserTasks().find(t => t.title === "D14 决策交接")!;
  expect(item.decisions![0]!.status).toBe("confirmed"); expect(item.handoff!.todos).toEqual(["第一项", "第二项"]);
  expect(container.querySelector("[aria-label='任务交接导出']")!.textContent).toContain("任务版本：1");
  expect(container.querySelector("a[href^='#tools?']")!.getAttribute("href")).toContain(`task=${item.id}&revision=1`);
  await type("任务标题", "未保存变化"); expect(button("复制交接 Markdown").disabled).toBe(true);
});
