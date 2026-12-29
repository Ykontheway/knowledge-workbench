// @vitest-environment jsdom
import { createElement, act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, afterEach, it, expect, vi } from "vitest";
import { ContextPage } from "./ContextPage";
import { contextLive } from "./client";
import raw from "./sample.generated.json";
import { validateContext } from "./contracts";
const data = validateContext(raw.packets[0],raw.packets[0]!.parameters,"sample");
vi.mock("../search/client",() => ({ searchLibraryIdentity:vi.fn(async()=>({...raw.packets[0]!.library, mode:"live",id:"a".repeat(64)})) }));
vi.mock("./client",async()=>({...await vi.importActual<typeof import("./client")>("./client"),contextLive:vi.fn()}));
let container: HTMLDivElement, root: ReturnType<typeof createRoot>;
beforeEach(async()=>{ (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT=true;vi.mocked(contextLive).mockReset();container=document.createElement("div");document.body.append(container);root=createRoot(container);
 await act(async()=>root.render(createElement(ContextPage,{route:{view:"context",kind:"browse",mode:"live"},preview:false}))); await change("knowledge"); });
afterEach(async()=>{await act(async()=>root.unmount());container.remove();});
async function change(value:string){await act(async()=>{const input=container.querySelector("input")!;Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(input,value);input.dispatchEvent(new Event("input",{bubbles:true}));});}
async function submit(){await act(async()=>{container.querySelector("form")!.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}));});}
it("取消请求后迟到结果不能重新出现",async()=>{
 let resolve!: (value:typeof data)=>void;vi.mocked(contextLive).mockImplementation(()=>new Promise(done=>{resolve=done;}));await submit();
 await act(async()=>{[...container.querySelectorAll("button")].find(b=>b.textContent==="取消生成")!.click();});
 await act(async()=>resolve(data));expect(container.querySelector("pre")).toBeNull();expect(container.textContent).toContain("生成已取消");
 expect(vi.mocked(contextLive).mock.calls[0]![3].aborted).toBe(true);
});
it("编辑查询撤销旧请求并清除结果",async()=>{
 let resolve!: (value:typeof data)=>void;vi.mocked(contextLive).mockImplementation(()=>new Promise(done=>{resolve=done;}));await submit();await change("changedquery");
 await act(async()=>resolve(data));expect(container.querySelector("pre")).toBeNull();expect(container.querySelector("input")!.value).toBe("changedquery");
 expect(vi.mocked(contextLive).mock.calls[0]![3].aborted).toBe(true);
});
it("失败显示错误，重新提交后显示完整原文",async()=>{
 vi.mocked(contextLive).mockRejectedValueOnce(Error("context_http_503")).mockResolvedValueOnce(data);await submit();expect(container.textContent).toContain("上下文生成未完成");expect(container.querySelector("pre")).toBeNull();
 await submit();expect(container.querySelector("pre[aria-label=完整上下文]")!.textContent).toBe(data.packet.context_text);expect(container.querySelector("[role=alert]")).toBeNull();
});
it("切换模式后旧结果不能写入新页面",async()=>{
 let resolve!: (value:typeof data)=>void;vi.mocked(contextLive).mockImplementation(()=>new Promise(done=>{resolve=done;}));await submit();
 await act(async()=>root.render(createElement(ContextPage,{route:{view:"context",kind:"browse",mode:"sample"},preview:false})));
 await act(async()=>resolve(data));expect(container.querySelector("pre")).toBeNull();expect(container.querySelector("input")).toBeNull();
});
