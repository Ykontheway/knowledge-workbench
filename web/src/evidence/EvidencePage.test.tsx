// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { webcrypto, createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EvidencePage } from "./EvidencePage";
import { sampleEvidence } from "./sample";
import { loadEvidence } from "./client";
import { evidenceHash, evidencePath, parseEvidenceRoute, type EvidenceReference } from "./route";
import { validateEvidence } from "./contracts";
import { sampleSearch } from "../search/sample";

const search = sampleSearch("健康检查"), hit = search.hits[0]!;
const sampleReference: EvidenceReference = { mode: "sample", unitId: hit.unitId, documentId: hit.documentId, checksum: hit.checksum, libraryId: search.library.id };
const sample = sampleEvidence(sampleReference);
const liveReference: EvidenceReference = { ...sampleReference, mode: "live", libraryId: "a".repeat(64) };
const packet = () => ({ ...sample, library: { ...sample.library, mode: "live", id: liveReference.libraryId, databasePath: "中文 资料库.db" } });
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
let container: HTMLDivElement, root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal("crypto", webcrypto); container = document.createElement("div"); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; vi.unstubAllGlobals(); });
async function render(reference = liveReference, preview = false) {
  await act(async () => root.render(createElement(EvidencePage, { route: { view: "evidence", kind: "detail", ...reference }, preview })));
}
async function settled() {
  await vi.waitFor(async () => {
    await act(async () => { await new Promise(done => setTimeout(done, 0)); });
    expect(container.textContent).not.toContain("正在读取完整证据");
  });
}
describe("D7 完整证据", () => {
  it("样例完整证据与快照、段落 hash 和版本相符，不发网络", async () => {
    const transport = vi.fn<typeof fetch>(); vi.stubGlobal("fetch", transport); await render(sampleReference, true); await settled();
    expect(container.querySelector("pre")?.textContent).toBe(sample.evidence.text);
    expect(createHash("sha256").update(sample.evidence.text).digest("hex")).toBe(sample.evidence.content_hash);
    expect(container.textContent).toContain(sample.evidence.document_checksum); expect(container.querySelector("a[href*='tab=documents&source=']")).not.toBeNull();
    expect(transport).not.toHaveBeenCalled();
  });
  it("本机绑定库和版本只读 GET，不携带浏览器凭据，超长段落完整显示", async () => {
    const text = "knowledge 中文🧪 ".repeat(160);
    const value = { ...packet(), evidence: { ...packet().evidence, text, start_char: 0, end_char: Array.from(text).length, content_hash: createHash("sha256").update(text).digest("hex") } };
    const transport = vi.fn<typeof fetch>(async () => json(value)); vi.stubGlobal("fetch", transport); await render(); await settled();
    expect(container.querySelector("pre")?.textContent).toBe(text); expect(container.textContent).toContain("中文 资料库.db");
    expect(transport.mock.calls[0]?.[0]).toBe(evidencePath(liveReference));
    expect(transport.mock.calls[0]?.[1]).toMatchObject({ method: "GET", credentials: "omit", redirect: "error" });
    expect(new Headers(transport.mock.calls[0]?.[1]?.headers).has("authorization")).toBe(false);
  });
  it("错版本、库、字符范围和段落 hash 不能显示为成功", async () => {
    for (const value of [{ ...packet(), library: { ...packet().library, id: "b".repeat(64) } },
      { ...packet(), evidence: { ...packet().evidence, document_checksum: "0".repeat(64) } },
      { ...packet(), evidence: { ...packet().evidence, end_char: 1 } },
      { ...packet(), evidence: { ...packet().evidence, text: sample.evidence.text.replace("健康", "秘密") } }]) {
      vi.stubGlobal("fetch", vi.fn<typeof fetch>(async () => json(value)));
      await expect(loadEvidence(liveReference, false, new AbortController().signal)).rejects.toThrow();
    }
    expect(() => validateEvidence(packet(), { ...liveReference, documentId: "00000000-0000-0000-0000-000000000000" })).toThrow();
  });
  it("读取失败显示原因且不显示正文，可手动重试", async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValueOnce(json({}, 409)).mockResolvedValueOnce(json(packet())); vi.stubGlobal("fetch", transport);
    await render(); await settled(); expect(container.querySelector("[role=alert]")?.textContent).toContain("版本引用不匹配"); expect(container.querySelector("pre")).toBeNull();
    await act(async () => { [...container.querySelectorAll<HTMLButtonElement>("button")].find(b => b.textContent === "重试读取")!.click(); }); await settled();
    expect(container.querySelector("pre")?.textContent).toBe(sample.evidence.text); expect(transport.mock.calls.filter(([url]) => String(url).startsWith("/v1/workbench/evidence/"))).toHaveLength(2);
  });
  it("切换到样例后晚到本机响应不能覆盖", async () => {
    let finish!: (value: Response) => void;
    vi.stubGlobal("fetch", vi.fn<typeof fetch>(() => new Promise(done => { finish = done; })));
    await render(); expect(container.textContent).toContain("正在读取完整证据");
    await render(sampleReference, true); await settled();
    await act(async () => { finish(json({ ...packet(), document: { ...packet().document, sourceTitle: "晚到本机私有资料" } })); });
    expect(container.textContent).not.toContain("晚到本机私有资料"); expect(container.textContent).toContain("公开样例");
  });
  it("原文中的 HTML 和脚本只以文本展示", async () => {
    const text = '<script>window.secret=1</script><img src=x onerror=alert(1)>知识';
    const data = packet(); const value = { ...data, evidence: { ...data.evidence, text, start_char: 0, end_char: Array.from(text).length, content_hash: createHash("sha256").update(text).digest("hex") } };
    vi.stubGlobal("fetch", vi.fn<typeof fetch>(async () => json(value))); await render(); await settled();
    expect(container.querySelector("pre")?.textContent).toBe(text); expect(container.querySelector("script")).toBeNull(); expect(container.querySelector("img")).toBeNull();
  });
  it("证据路由严格绑定引用，拒绝未知、重复、缺失和跨模式参数", () => {
    const hash = evidenceHash(hit, search.library);
    expect(parseEvidenceRoute(hash)).toMatchObject({ kind: "detail", ...sampleReference });
    for (const raw of [hash + "&query=private", hash + "&mode=sample", "#evidence/" + hit.unitId,
      hash.replace("mode=sample", "mode=live"), hash.replace(hit.unitId, "bad"), hash + "?extra"]) expect(parseEvidenceRoute(raw).kind).toBe("invalid");
  });
});
