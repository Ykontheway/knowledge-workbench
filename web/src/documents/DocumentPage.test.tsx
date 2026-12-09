// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sampleLibraryPage } from "../library/sample";
import type { LibraryDocument } from "../library/types";
import { DocumentPage } from "./DocumentPage";
import { loadDocument, validateDocument, type DocumentData } from "./client";
import { documentHash, documentPath, parseDocumentRoute, type DocumentReference } from "./route";
const page = sampleLibraryPage({ view: "library", kind: "browse", mode: "sample", resource: "documents", limit: 20, offset: 0 });
const doc = page.items[0] as LibraryDocument;
const sample: DocumentReference = { mode: "sample", documentId: doc.id, checksum: doc.checksum, libraryId: page.library.id };
const live: DocumentReference = { ...sample, mode: "live", libraryId: "a".repeat(64) };
let fixture: DocumentData, container: HTMLDivElement, root: Root;
beforeEach(async () => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; vi.stubGlobal("crypto", webcrypto); fixture = await loadDocument(sample, true, new AbortController().signal); container = document.createElement("div"); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; vi.unstubAllGlobals(); });
const packet = () => ({ ...fixture, library: { ...fixture.library, id: live.libraryId, mode: "live", databasePath: "中文 资料库.db" } });
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
async function render(reference = live) { await act(async () => root.render(createElement(DocumentPage, { route: { view: "document", kind: "detail", ...reference }, preview: false }))); }
async function settled() { await vi.waitFor(async () => { await act(async () => { await new Promise(done => setTimeout(done, 0)); }); expect(container.textContent).not.toContain("正在读取文档…"); }); }
it("完整样例内容、来源和版本一致，不发送本机请求", async () => {
  const transport = vi.fn<typeof fetch>(); vi.stubGlobal("fetch", transport); await render(sample); await settled();
  expect(container.querySelector("pre")?.textContent).toBe(fixture.content.text); expect(container.textContent).toContain(doc.checksum); expect(container.textContent).toContain(fixture.source.uri); expect(transport).not.toHaveBeenCalled();
});
it("真实文档 GET 固定库与版本并省略浏览器凭据", async () => {
  const transport = vi.fn<typeof fetch>(async () => json(packet())); vi.stubGlobal("fetch", transport); await render(); await settled();
  expect(transport.mock.calls[0]?.[0]).toBe(documentPath(live)); expect(transport.mock.calls[0]?.[1]).toMatchObject({ method: "GET", credentials: "omit", redirect: "error" }); expect(container.querySelector("pre")?.textContent).toBe(fixture.content.text);
});
it("错误 checksum、库绑定与字符数不能显示成功", async () => {
  for (const value of [{ ...packet(), library: { ...packet().library, id: "b".repeat(64) } }, { ...packet(), content: { ...fixture.content, charCount: 1 } }, { ...packet(), content: { ...fixture.content, text: fixture.content.text!.replace("服务", "秘密") } }]) {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>(async () => json(value))); await expect(loadDocument(live, false, new AbortController().signal)).rejects.toThrow();
  }
  expect(() => validateDocument(packet(), { ...live, checksum: "0".repeat(64) })).toThrow();
});
it("全文不可还原时显示元数据和明确提示，不显示部分正文", async () => {
  vi.stubGlobal("fetch", vi.fn<typeof fetch>(async () => json({ ...packet(), content: { status: "unavailable", text: null, charCount: null, reason: "saved_content_incomplete" } })));
  await render(); await settled(); expect(container.textContent).toContain("全文暂不可用"); expect(container.textContent).toContain(doc.id); expect(container.querySelector("pre")).toBeNull();
});
it("失败可重试，错误响应不会保留正文", async () => {
  const transport = vi.fn<typeof fetch>().mockResolvedValueOnce(json({},409)).mockResolvedValueOnce(json(packet())); vi.stubGlobal("fetch",transport);
  await render(); await settled(); expect(container.querySelector("[role=alert]")?.textContent).toContain("版本不匹配"); expect(container.querySelector("pre")).toBeNull();
  await act(async () => [...container.querySelectorAll<HTMLButtonElement>("button")].find(b => b.textContent === "重试读取")!.click()); await settled(); expect(container.querySelector("pre")?.textContent).toBe(fixture.content.text);
});
it("切换引用阻止晚到本机内容覆盖样例", async () => {
  let finish!: (value: Response) => void; vi.stubGlobal("fetch", vi.fn<typeof fetch>(() => new Promise(done => { finish = done; })));
  await render(); await render(sample); await settled(); await act(async () => finish(json({ ...packet(), document: { ...fixture.document, sourceTitle: "晚到私有资料" } })));
  expect(container.textContent).not.toContain("晚到私有资料"); expect(container.textContent).toContain("公开样例");
});
it("原文 HTML 使用文本节点显示", async () => {
  const text = '<script>secret()</script><img src=x onerror=alert(1)>中文🧪'; const digest = await webcrypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  const checksum = Array.from(new Uint8Array(digest), b=>b.toString(16).padStart(2,"0")).join("");
  const value = { ...packet(), document: { ...fixture.document, checksum }, content: { status: "ready", text, charCount: Array.from(text).length, reason: null } };
  vi.stubGlobal("fetch",vi.fn<typeof fetch>(async()=>json(value))); await render({ ...live, checksum }); await settled(); expect(container.querySelector("pre")?.textContent).toBe(text); expect(container.querySelector("script,img")).toBeNull();
});
it("文档路由拒绝缺失、重复、未知参数和跨模式库引用", () => {
  const hash = documentHash(doc,page.library); expect(parseDocumentRoute(hash)).toMatchObject({ kind: "detail", ...sample });
  for(const raw of [hash+"&database=private",hash+"&mode=sample",hash.replace("mode=sample","mode=live"),"#document/"+doc.id,hash+"?extra"]) expect(parseDocumentRoute(raw).kind).toBe("invalid");
});
