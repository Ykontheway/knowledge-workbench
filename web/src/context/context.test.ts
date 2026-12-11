import { webcrypto } from "node:crypto";
import { it, expect, vi, afterEach } from "vitest";
import raw from "./sample.generated.json";
import { validateContext, verifyContextHashes, validateParameters } from "./contracts";
import { parseContextRoute } from "./route";
import { contextLive } from "./client";
afterEach(() => vi.unstubAllGlobals());
it("只接受模式路由，查询不会进入 URL", () => {
  expect(parseContextRoute("#context?mode=live").kind).toBe("browse");
  for (const hash of ["#context?query=x", "#context?mode=live&mode=sample", "#context/other", "#context?mode=sample&"]) expect(parseContextRoute(hash).kind).toBe("invalid");
});
it("响应拒绝原文篡改、错误版本范围、预算和重复引用", () => {
  const packet = raw.packets[0]!;
  const mutations = [(p: typeof packet) => { p.packet.context_text += "x"; }, (p: typeof packet) => { p.packet.blocks[0]!.citation.quote += "x"; },
    (p: typeof packet) => { p.packet.blocks[0]!.document_checksum = "bad"; }, (p: typeof packet) => { p.parameters.maxChars++; },
    (p: typeof packet) => { p.packet.blocks[1]!.lineage_id = p.packet.blocks[0]!.lineage_id; }, (p: typeof packet) => { p.library.id = "other"; }];
  for (const mutate of mutations) { const p = structuredClone(packet); mutate(p); expect(() => validateContext(p, packet.parameters, "sample", packet.library.id)).toThrow(); }
});
it("完整段落 hash 不匹配拒绝展示", async () => {
  vi.stubGlobal("crypto",webcrypto); const packet = structuredClone(raw.packets[0]!); packet.anchors[0]!.contentHash="0".repeat(64);
  await expect(verifyContextHashes(validateContext(packet,packet.parameters,"sample"))).rejects.toThrow("context_invalid_response");
});
it("字符和条数严格验证，不接受 token 或其他控制", () => {
  const p=raw.packets[0]!.parameters;
  for (const value of [{...p,maxChars:-1},{...p,maxChars:16001},{...p,maxUnits:0},{...p,maxUnits:6},{...p,maxChars:true},{...p,max_tokens:1}]) expect(()=>validateParameters(value)).toThrow();
});
it("公开模式不能调用本机，失败不被当成空结果", async () => {
  const transport=vi.fn<typeof fetch>(); vi.stubGlobal("fetch",transport);
  const p=raw.packets[0]!;
  await expect(contextLive(p.parameters,{...p.library,mode:"sample"},true,new AbortController().signal)).rejects.toThrow("context_live_disabled");
  expect(transport).not.toHaveBeenCalled();
  transport.mockResolvedValue(new Response('{}',{status:503}));
  await expect(contextLive(p.parameters,{...p.library,mode:"live"},false,new AbortController().signal)).rejects.toThrow("context_http_503");
});
