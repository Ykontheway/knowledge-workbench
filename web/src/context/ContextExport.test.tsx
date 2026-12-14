// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { Blob as NodeBlob } from "node:buffer";
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import { ContextExport } from "./ContextExport";
import { validateContext } from "./contracts";
import { contextMarkdown, contextFilename } from "./export";
import raw from "./sample.generated.json";

let container:HTMLDivElement,root:ReturnType<typeof createRoot>;
const data=()=>validateContext(structuredClone(raw.packets[0]!),raw.packets[0]!.parameters,"sample");
const copied=vi.fn<(text:string)=>Promise<void>>(),urls=vi.fn<(blob:Blob)=>string>(),revoke=vi.fn<(url:string)=>void>();
beforeEach(()=>{(globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;container=document.createElement('div');document.body.append(container);root=createRoot(container);copied.mockReset().mockResolvedValue();urls.mockReset().mockReturnValue('blob:d12');revoke.mockReset();vi.stubGlobal('Blob',NodeBlob);Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:copied}});vi.spyOn(URL,'createObjectURL').mockImplementation(obj=>urls(obj as Blob));vi.spyOn(URL,'revokeObjectURL').mockImplementation(revoke);});
afterEach(async()=>{await act(async()=>root.unmount());container.remove();vi.restoreAllMocks();vi.unstubAllGlobals();vi.useRealTimers();delete (navigator as {clipboard?:unknown}).clipboard;});
async function render(d=data()){await act(async()=>root.render(createElement(ContextExport,{data:d})));}
async function click(label:string){await act(async()=>{[...container.querySelectorAll('button')].find(b=>b.textContent!.includes(label))!.click();});}
describe('D12 复制与下载',()=>{
  it('复制当前 Markdown 成功后才提示已复制',async()=>{const d=data();await render(d);await click('复制 Markdown');expect(copied).toHaveBeenCalledWith(contextMarkdown(d));expect(container.textContent).toContain('已复制 Markdown');expect(urls).not.toHaveBeenCalled();});
  it('拒绝剪贴板后可下载相同 UTF-8 内容，释放创建的地址',async()=>{vi.useFakeTimers();copied.mockRejectedValueOnce(Error('denied private detail'));const d=data();await render(d);await click('复制 Markdown');expect(container.textContent).toContain('复制未确认');expect(container.textContent).not.toContain('private detail');
    let filename='';vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(function(this:HTMLAnchorElement){filename=this.download;});await click('下载 Markdown');expect(filename).toBe(contextFilename(d));expect(await urls.mock.calls[0]![0].text()).toBe(contextMarkdown(d));expect(urls.mock.calls[0]![0].type).toBe('text/markdown;charset=utf-8');expect(document.querySelector('a[download]')).toBeNull();
    await act(async()=>vi.advanceTimersByTime(1000));expect(revoke).toHaveBeenCalledWith('blob:d12');expect(container.textContent).toContain('已请求下载');});
  it('没有剪贴板接口时给出下载替代',async()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined});await render();await click('复制 Markdown');expect(container.textContent).toContain('此浏览器无法复制');expect(container.querySelectorAll('button')[1]!.disabled).toBe(false);});
  it('复制等待超时后迟到结果不显示成功',async()=>{vi.useFakeTimers();let resolve!:()=>void;copied.mockImplementation(()=>new Promise(done=>{resolve=done;}));await render();await click('复制 Markdown');expect(container.querySelector('button')!.disabled).toBe(true);await act(async()=>vi.advanceTimersByTime(5000));expect(container.textContent).toContain('复制未确认');await act(async()=>resolve());expect(container.textContent).not.toContain('已复制 Markdown');});
  it('更换结果时清除提示，迟到的复制结果不会覆盖',async()=>{let resolve!:()=>void;copied.mockImplementation(()=>new Promise(done=>{resolve=done;}));await render();await click('复制 Markdown');const p=raw.packets[1]!;await render(validateContext(p,p.parameters,'sample'));await act(async()=>resolve());expect(container.textContent).not.toContain('已复制 Markdown');expect(container.querySelector('button')!.disabled).toBe(false);});
  it('下载失败可重新尝试，错误详情不透传',async()=>{urls.mockImplementationOnce(()=>{throw Error('private-path');});vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});await render();await click('下载 Markdown');expect(container.textContent).toContain('下载未完成');expect(container.textContent).not.toContain('private-path');await click('下载 Markdown');expect(container.textContent).toContain('已请求下载');});
  it('空上下文禁用两种导出',async()=>{const p=raw.packets[2]!;await render(validateContext(p,p.parameters,'sample'));expect([...container.querySelectorAll('button')].every(b=>b.disabled)).toBe(true);expect(container.textContent).toContain('没有选入证据');expect(copied).not.toHaveBeenCalled();});
});
