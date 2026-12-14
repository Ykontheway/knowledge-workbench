// @vitest-environment jsdom
import { createElement, act } from "react";
import { createRoot } from "react-dom/client";
import { webcrypto, createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { it, expect, vi, beforeEach, afterEach } from "vitest";
import raw from "./sample.generated.json";
import { sampleContext } from "./sample";
vi.mock("../preview", async () => ({ ...await vi.importActual<typeof import("../preview")>("../preview"), isReplayPreview: () => true }));
import App from "../App";
let container: HTMLDivElement, root: ReturnType<typeof createRoot>;
beforeEach(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; vi.stubGlobal("crypto", webcrypto); container = document.createElement("div"); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); delete (navigator as { clipboard?: unknown }).clipboard; });
it("16 组真实回放绑定快照，完整上下文和证据 hash 全部一致", async () => {
  expect(raw.snapshotSha256).toBe(createHash("sha256").update(readFileSync(new NodeURL("../../../demo/snapshot.json", import.meta.url))).digest("hex"));
  for (const packet of raw.packets) expect((await sampleContext(packet.parameters)).packet).toEqual(packet.packet);
});
it("公开 App 展示上下文和证据入口，改变预算清除旧结果且不发请求", async () => {
  const transport = vi.fn<typeof fetch>(); vi.stubGlobal("fetch", transport); window.history.replaceState(null, "", "#context?mode=sample");
  await act(async () => root.render(createElement(App)));
  const submit = () => container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  await act(async () => { submit(); await new Promise(r => setTimeout(r, 30)); });
  expect(container.querySelector("pre[aria-label=完整上下文]")?.textContent).toBe(raw.packets[0]!.packet.context_text);
  expect(container.querySelectorAll("article a[href^='#evidence/']")).toHaveLength(2);
  await act(async () => { const select = container.querySelectorAll("select")[1]!; select.value = "500:5"; select.dispatchEvent(new Event("change", { bubbles: true })); });
  expect(container.querySelector("pre")).toBeNull();
  await act(async () => { submit(); await new Promise(r => setTimeout(r, 30)); });
  expect(container.textContent).toContain("字符预算不足"); expect(container.textContent).not.toContain("未找到匹配证据");
  expect(transport).not.toHaveBeenCalled(); expect(container.querySelector("input")).toBeNull();
});
it("本机和携带个人查询的深链接被阻断", async () => {
  const transport = vi.fn<typeof fetch>(); vi.stubGlobal("fetch", transport);
  for (const hash of ["#context?mode=live", "#context?mode=sample&query=private"]){
    window.history.replaceState(null, "", hash); await act(async () => { window.dispatchEvent(new HashChangeEvent("hashchange")); root.render(createElement(App)); });
    expect(container.querySelector("pre")).toBeNull(); expect(container.querySelector("input")).toBeNull();
  }
  expect(transport).not.toHaveBeenCalled();
});
it("D12 公开结果可复制并下载同一份 Markdown，不向服务器发送内容", async () => {
  const transport=vi.fn<typeof fetch>();vi.stubGlobal("fetch",transport);
  const clipboard=vi.fn<(value:string)=>Promise<void>>().mockRejectedValueOnce(Error("denied"));
  Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:clipboard}});
  let downloaded:Blob|undefined;
  vi.spyOn(URL,"createObjectURL").mockImplementation(blob=>{downloaded=blob as Blob;return "blob:d12-public";});
  vi.spyOn(HTMLAnchorElement.prototype,"click").mockImplementation(()=>{});
  window.history.replaceState(null,"","#context?mode=sample");await act(async()=>root.render(createElement(App)));
  await act(async()=>{container.querySelector("form")!.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,30));});
  await act(async()=>{[...container.querySelectorAll("button")].find(b=>b.textContent?.includes("复制 Markdown"))!.click();});
  expect(container.textContent).toContain("复制未确认");
  await act(async()=>{[...container.querySelectorAll("button")].find(b=>b.textContent?.includes("下载 Markdown"))!.click();});
  expect(downloaded).toBeDefined();expect(clipboard.mock.calls[0]![0]).toContain(raw.packets[0]!.packet.context_text);
  expect(clipboard.mock.calls[0]![0]).toContain(raw.packets[0]!.packet.blocks[0]!.document_checksum);
  expect(container.textContent).toContain("已请求下载");expect(transport).not.toHaveBeenCalled();
});
it("D12 修改预算会移除导出控件，空结果的复制和下载均不可用", async()=>{
  const transport=vi.fn<typeof fetch>();vi.stubGlobal("fetch",transport);window.history.replaceState(null,"","#context?mode=sample");await act(async()=>root.render(createElement(App)));
  const submit=()=>container.querySelector("form")!.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}));
  await act(async()=>{submit();await new Promise(r=>setTimeout(r,30));});
  expect(container.querySelector("[aria-label=上下文导出]")).not.toBeNull();
  await act(async()=>{const select=container.querySelectorAll("select")[1]!;select.value="0:5";select.dispatchEvent(new Event("change",{bubbles:true}));});
  expect(container.querySelector("[aria-label=上下文导出]")).toBeNull();
  await act(async()=>{submit();await new Promise(r=>setTimeout(r,30));});
  expect([...container.querySelectorAll<HTMLButtonElement>("[aria-label=上下文导出] button")].every(b=>b.disabled)).toBe(true);
  expect(transport).not.toHaveBeenCalled();
});
