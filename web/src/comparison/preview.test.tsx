// @vitest-environment jsdom
import { act,createElement } from "react";
import { createRoot,type Root } from "react-dom/client";
import { webcrypto } from "node:crypto";
import { afterEach,beforeEach,expect,it,vi } from "vitest";
import { snapshot } from "../data";
import { documentHash } from "../documents/route";
import { diffHash } from "./route";
vi.mock("../preview",async()=>({...await vi.importActual<typeof import("../preview")>("../preview"),isReplayPreview:()=>true}));
import App from "../App";
const source=snapshot.sources.find(s=>s.documents.length===3)!,old=source.documents[0]!,next=source.documents[1]!,library={mode:"sample" as const,id:"knowledge-public-snapshot-v1"};
let container:HTMLDivElement,root:Root;
beforeEach(()=>{(globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;vi.stubGlobal("crypto",webcrypto);container=document.createElement("div");document.body.append(container);root=createRoot(container);});
afterEach(async()=>{await act(async()=>root.unmount());document.body.innerHTML="";vi.unstubAllGlobals();});
async function settled(){for(let i=0;i<30;i++){await act(async()=>{await new Promise(done=>setTimeout(done,10));});if(!/正在读取(?:文档|历史|版本差异|完整证据)…/.test(container.textContent??""))break;}expect(container.textContent).not.toMatch(/正在读取(?:文档|历史|版本差异|完整证据)…/);}
async function navigate(hash:string){await act(async()=>{window.location.hash=hash;window.dispatchEvent(new HashChangeEvent("hashchange"));});await settled();}
it("公开文档历史→差异→旧证据→历史可往返，不发送个人或本机请求",async()=>{
  const transport=vi.fn<typeof fetch>();vi.stubGlobal("fetch",transport);window.history.replaceState(null,"",documentHash(next,library));await act(async()=>root.render(createElement(App)));await settled();
  const compare=[...container.querySelectorAll<HTMLAnchorElement>("a")].find(a=>a.textContent==="与所看版本比较"&&a.hash.includes(old.id))!;expect(compare).toBeDefined();await navigate(compare.hash);expect(container.textContent).toContain("版本差异");expect(container.querySelectorAll("article")).toHaveLength(10);
  const evidence=container.querySelector<HTMLAnchorElement>("article[aria-label=删除段落] a")!;expect(evidence).toBeDefined();await navigate(evidence.hash);expect(container.textContent).toContain("跨版本追溯");expect(container.querySelector("pre")).not.toBeNull();
  const document=[...container.querySelectorAll<HTMLAnchorElement>("a")].find(a=>a.textContent==="查看完整文档")!;await navigate(document.hash);expect(container.textContent).toContain("正在查看：历史版本");expect(transport).not.toHaveBeenCalled();expect(container.querySelector("input[type=file],textarea")).toBeNull();
});
it("公开差异深链接允许固定样例，拒绝本机版本",async()=>{
  const transport=vi.fn<typeof fetch>();vi.stubGlobal("fetch",transport);window.history.replaceState(null,"",diffHash(old,next,{mode:"live",id:"a".repeat(64)}));await act(async()=>root.render(createElement(App)));expect(container.textContent).toContain("此入口不在预览范围");expect(container.querySelector("article")).toBeNull();
  await navigate(diffHash(old,next,library));expect(container.querySelectorAll("article")).toHaveLength(10);expect(transport).not.toHaveBeenCalled();
});
