import raw from "./sample.generated.json";
import { snapshot } from "../data";
import { validateSearch } from "./contracts";

export const sampleQueries = raw.packets.map(packet => packet.query);
export function sampleSearch(query: string) {
  const packet = raw.packets.find(packet => packet.query === query);
  if (!packet || raw.packageVersion !== "0.1.0") throw Error("search_sample_missing");
  const result = validateSearch(packet, query, "sample", "knowledge-public-snapshot-v1");
  if (result.evaluatedAt !== snapshot.as_of) throw Error("search_sample_drift");
  for (const hit of result.hits) {
    const source = snapshot.sources.find(source => source.id === hit.sourceId);
    const document = source?.documents.find(document => document.id === hit.documentId);
    const unit = document?.units.find(unit => unit.id === hit.unitId);
    if (!source || !document || !unit || source.head_document_id !== document.id || unit.status !== "active" ||
        document.checksum !== hit.checksum || !unit.text.startsWith(hit.excerpt) || unit.start_char !== hit.startChar || unit.end_char !== hit.endChar) throw Error("search_sample_drift");
  }
  return result;
}
