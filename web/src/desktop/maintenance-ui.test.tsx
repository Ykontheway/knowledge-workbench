// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, afterEach, it, expect, vi } from "vitest";
import { MaintenancePanel } from "./MaintenancePanel";
import { FirstRun } from "../entry/FirstRun";
import type { DesktopApi, VersionInfo } from "./api";
import { useWorkbenchShortcuts } from "../shared/shortcuts";
vi.mock("../preview", async () => ({ ...await vi.importActual<typeof import("../preview")>("../preview"), isReplayPreview: () => true }));
let root: Root, container: HTMLDivElement;
beforeEach(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; container = document.createElement("div"); document.body.append(container); root = createRoot(container); localStorage.clear(); window.history.replaceState(null, "", "#home"); });
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; delete window.knowledgeDesktop; vi.unstubAllGlobals(); });
const info: VersionInfo = { schemaVersion: 1, version: "0.1.0-alpha.1", coreVersion: "0.1.0", platform: "darwin", architecture: "arm64", packaged: true, dataFormat: 1, startupError: null, upgradeBackup: true, runtime: { status: "ready", frozen: true, checks: { fts5: "ready" } } };
const report = { schemaVersion: 1 as const, coreVersion: "0.1.0", createdAt: "2026-12-15T01:00:00Z", counts: { documents: 3, tasks: 2, jobs: 4 } };
function mockApi() {
  const api = { version: vi.fn(async () => info), backup: vi.fn(async () => ({ canceled: false, report })), inspectBackup: vi.fn(async () => ({ canceled: false, token: "confirmed-token", report })), restoreBackup: vi.fn(async () => ({ ...report, status: "restored" })), diagnostics: vi.fn(async () => ({ canceled: false })) };
  window.knowledgeDesktop = api as unknown as DesktopApi; return api;
}
async function click(text: string) { const button = [...container.querySelectorAll("button")].find(button => button.textContent?.includes(text)); expect(button).toBeTruthy(); await act(async () => button!.click()); }
it("选择与校验不恢复，显示数量后显式确认才调用恢复", async () => {
  const api = mockApi(); await act(async () => root.render(createElement(MaintenancePanel)));
  expect(container.textContent).toContain("darwin / arm64"); await click("选择备份并校验"); expect(api.restoreBackup).not.toHaveBeenCalled(); expect(container.textContent).toContain("3 个文档版本"); expect(container.textContent).toContain("2 个任务");
  await click("取消恢复"); expect(api.restoreBackup).not.toHaveBeenCalled(); await click("选择备份并校验"); await click("确认恢复当前资料库"); expect(api.restoreBackup).toHaveBeenCalledExactlyOnceWith("confirmed-token"); expect(container.textContent).toContain("资料库与任务已恢复"); expect(container.textContent).not.toContain("等待恢复");
});
it("导出备份与诊断给出成功状态，损坏备份不出现确认入口", async () => {
  const api = mockApi(); await act(async () => root.render(createElement(MaintenancePanel))); await click("导出一致性备份"); expect(api.backup).toHaveBeenCalledOnce(); expect(container.textContent).toContain("备份已保存"); await click("导出诊断报告"); expect(container.textContent).toContain("诊断报告已保存"); api.inspectBackup.mockRejectedValueOnce(Error("invalid")); await click("选择备份并校验"); expect(container.querySelector('[role="alert"]')?.textContent).toContain("操作未完成"); expect(api.restoreBackup).not.toHaveBeenCalled();
});
it("首次样例引导只有公开入口，完成后记住当前版本且可重开", async () => {
  const transport = vi.fn(); vi.stubGlobal("fetch", transport); await act(async () => root.render(createElement(FirstRun, { preview: true })));
  expect([...container.querySelectorAll("a")].every(a => a.getAttribute("href")?.includes("sample"))).toBe(true); await click("我已了解"); expect(container.querySelector("section")).toBeNull(); await click("重新打开"); expect(container.querySelector("section")).not.toBeNull(); expect(transport).not.toHaveBeenCalled();
});
function Shortcuts() { useWorkbenchShortcuts(); return createElement("button", { "data-shortcut": "save", onClick: () => { container.dataset.saved = "yes"; } }, "save"); }
it("Ctrl/Cmd 快捷键保留预览模式，组合输入期间不导航或保存", async () => {
  await act(async () => root.render(createElement(Shortcuts)));
  for (const modifier of ["ctrlKey", "metaKey"]) {
    await act(async () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", [modifier]: true, cancelable: true }))); expect(window.location.hash).toBe("#search?mode=sample");
    window.history.replaceState(null, "", "#home");
  }
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, isComposing: true })); expect(window.location.hash).toBe("#home");
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "s", metaKey: true, isComposing: true })); expect(container.dataset.saved).toBeUndefined();
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "s", metaKey: true, cancelable: true })); expect(container.dataset.saved).toBe("yes");
});
