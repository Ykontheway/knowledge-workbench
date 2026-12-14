import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import { contextMarkdown, contextFilename } from "./export";
import { preamble, validateContext, type ContextData, type ContextBlock } from "./contracts";
import raw from "./sample.generated.json";
const packet = () => validateContext(structuredClone(raw.packets[0]!), raw.packets[0]!.parameters, "sample");
function jsonBlocks(text: string) {
  return Array.from(text.matchAll(/^(`{3,})json\n([\s\S]*?)\n\1$/gm), m => JSON.parse(m[2]!));
}
function records(block: ContextBlock) {
  const c=block.citation;
  return {label:block.label,citation_id:c.id,source_uri:block.source_uri,locator:c.locator,source_id:c.source_id,document_id:c.document_id,unit_id:c.knowledge_unit_id,lineage_id:block.lineage_id,document_checksum:block.document_checksum,start_char:c.start_char,end_char:c.end_char,status:block.status,stale_reason:block.stale_reason,section_path:block.section_path,quote:c.quote};
}
describe("D12 可还原的上下文 Markdown",()=>{
  it("全部有证据的公开组合保留完整服务文本、原文和版本，空结果拒绝导出",()=>{
    for(const p of raw.packets){
      const d=validateContext(p,p.parameters,"sample");
      if(!d.packet.blocks.length){expect(()=>contextMarkdown(d)).toThrow("context_export_empty");continue;}
      const markdown=contextMarkdown(d), blocks=jsonBlocks(markdown);
      expect(markdown).toContain(d.packet.context_text);expect(blocks[0].资料库ID).toBe(d.library.id);expect(blocks[0].字符预算).toBe(d.packet.max_chars);
      d.packet.blocks.forEach((b,i)=>{expect(blocks[i+1].quote).toBe(b.citation.quote);expect(blocks[i+1].document_id).toBe(b.citation.document_id);expect(blocks[i+1].document_checksum).toBe(b.document_checksum);expect(createHash("sha256").update(blocks[i+1].quote).digest("hex")).toBe(d.anchors[i]!.contentHash);});
      expect(contextMarkdown(d)).toBe(markdown);
    }
  });
  it("包含反引号、Markdown、HTML、CRLF 和 emoji 的原文能精确还原",()=>{
    const d=structuredClone(packet()) as ContextData;
    const quote='knowledge 中文🧪\r\n```\r\n# 标题\n<script>example</script>\n`````\n末尾';
    const b={...d.packet.blocks[0]!,citation:{...d.packet.blocks[0]!.citation,quote,start_char:0,end_char:Array.from(quote).length}};
    const context=preamble+JSON.stringify(records(b))+'\n';
    const value={...d,parameters:{query:'查询\u0060\u0060\u0060\u0060',maxChars:16000,maxUnits:1},packet:{...d.packet,query:'查询\u0060\u0060\u0060\u0060',max_chars:16000,max_units:1,blocks:[b],skipped:[],context_text:context,used_chars:Array.from(context).length},anchors:[{...d.anchors[0]!,contentHash:createHash('sha256').update(quote).digest('hex')}]};
    const markdown=contextMarkdown(value);
    expect(jsonBlocks(markdown)[1].quote).toBe(quote);expect(markdown).toContain('``````text\n'+quote+'\n``````');expect(markdown).toContain(context);
  });
  it("本机导出保留来源和版本，不额外包含数据库路径，文件名不含查询",()=>{
    const d=packet();const live={...d,parameters:{...d.parameters,query:'中文privatequery'},packet:{...d.packet,query:'中文privatequery'},library:{...d.library,mode:'live' as const,id:'a'.repeat(64),databasePath:'private-database-path'}};
    const markdown=contextMarkdown(live);expect(markdown).toContain('本机只读上下文');expect(markdown).not.toContain('private-database-path');
    expect(contextFilename(live)).toMatch(/^knowledge-context-live-\d{8}T\d{9}Z\.md$/);expect(contextFilename(live)).not.toContain('privatequery');
  });
  it("参数、库或原文范围错配不能导出",()=>{
    const d=packet();expect(()=>contextMarkdown({...d,parameters:{...d.parameters,maxChars:1}})).toThrow();
    expect(()=>contextMarkdown({...d,packet:{...d.packet,context_text:'wrong'}})).toThrow();
  });
});
