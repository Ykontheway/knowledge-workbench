// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sampleLibraryPage } from "../library/sample";
import type { LibraryDocument } from "../library/types";
import { documentHash } from "./route";
vi.mock("../preview",async()=>({ ...await vi.importActual<typeof import("../preview")>("../preview"),isReplayPreview:()=>true }));
import App from "../App";
let container: HTMLDivElement, root: Root;
beforeEach(()=>{ (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT=true; vi.stubGlobal("crypto",webcrypto); container=document.createElement("div"); document.body.append(container); root=createRoot(container); });
afterEach(async()=>{ await act(async()=>root.unmount()); document.body.innerHTML=""; vi.unstubAllGlobals(); });
it("公开资料列表可打开完整文档和来源，无个人输入和后端请求",async()=>{
  const transport=vi.fn<typeof fetch>(); vi.stubGlobal("fetch",transport); window.history.replaceState(null,"","#library?mode=sample&tab=documents"); await act(async()=>root.render(createElement(App)));
  await vi.waitFor(async()=>{ await act(async()=>new Promise(done=>setTimeout(done,0))); expect(container.querySelector("a[href^='#document/']")).not.toBeNull(); });
  const href=container.querySelector("a[href^='#document/']")!.getAttribute("href")!; await act(async()=>{ window.location.hash=href; window.dispatchEvent(new HashChangeEvent("hashchange")); });
  await vi.waitFor(async()=>{ await act(async()=>new Promise(done=>setTimeout(done,0))); expect(container.querySelector("pre")).not.toBeNull(); });
  expect(container.textContent).toContain("全文 checksum 已核对"); expect(container.textContent).toContain("来源 ID"); expect(container.querySelector("input")).toBeNull(); expect(transport).not.toHaveBeenCalled();
});
it("公开站点拒绝本机文档深链接",async()=>{
  const page=sampleLibraryPage({view:"library",kind:"browse",mode:"sample",resource:"documents",limit:20,offset:0}); const doc=page.items[0] as LibraryDocument;
  const transport=vi.fn<typeof fetch>(); vi.stubGlobal("fetch",transport); window.history.replaceState(null,"",documentHash(doc,{mode:"live",id:"a".repeat(64)})); await act(async()=>root.render(createElement(App)));
  expect(container.textContent).toContain("此预览仅开放静态回放"); expect(container.querySelector("pre")).toBeNull(); expect(transport).not.toHaveBeenCalled();
});
