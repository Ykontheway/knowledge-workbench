import raw from "./sample.generated.json";
import { snapshot } from "../data";
import { validateContext, validateParameters, verifyContextHashes, type ContextParameters } from "./contracts";
export const contextQueries = [...new Set(raw.packets.map(p => p.parameters.query))];
export const contextPresets = [{ maxChars: 8000, maxUnits: 5, label: "8000 字符 · 最多 5 条" }, { maxChars: 8000, maxUnits: 1, label: "8000 字符 · 最多 1 条" }, { maxChars: 500, maxUnits: 5, label: "500 字符 · 预算不足示例" }, { maxChars: 0, maxUnits: 5, label: "0 字符 · 零预算示例" }];
export async function sampleContext(parameters: ContextParameters) {
  parameters = validateParameters(parameters);
  const packet = raw.packets.find(p => p.parameters.query === parameters.query && p.parameters.maxChars === parameters.maxChars && p.parameters.maxUnits === parameters.maxUnits);
  if (!packet || raw.packageVersion !== "0.1.0") throw Error("context_sample_missing");
  const data = validateContext(packet, parameters, "sample", "knowledge-public-snapshot-v1");
  if (data.packet.evaluated_at !== snapshot.as_of) throw Error("context_sample_drift");
  for (const block of data.packet.blocks) {
    const c = block.citation, source = snapshot.sources.find(s => s.id === c.source_id), doc = source?.documents.find(d => d.id === c.document_id), unit = doc?.units.find(u => u.id === c.knowledge_unit_id);
    if (!source || !doc || !unit || source.head_document_id !== doc.id || unit.status !== "active" || unit.text !== c.quote || unit.start_char !== c.start_char ||
        unit.end_char !== c.end_char || doc.checksum !== block.document_checksum || unit.lineage_id !== block.lineage_id || source.uri !== block.source_uri) throw Error("context_sample_drift");
  }
  return verifyContextHashes(data);
}
