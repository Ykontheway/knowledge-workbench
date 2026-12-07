import { index } from "../data";
import raw from "./sample.generated.json";
import { validateEvidence } from "./contracts";
import type { EvidenceReference } from "./route";

export function sampleEvidence(reference: EvidenceReference) {
  const match = index.unit(reference.unitId);
  const packet = raw.packets.find(packet => packet.evidence.unit_id === reference.unitId);
  if (!match || !packet) throw Error("evidence_not_found");
  const { unit, document, source } = match;
  if (document.id !== reference.documentId || document.checksum !== reference.checksum) throw Error("evidence_version_mismatch");
  const data = validateEvidence(packet, reference);
  if (data.evidence.text !== unit.text || data.evidence.content_hash !== unit.content_hash || data.document.sourceId !== source.id
      || data.evidence.start_char !== unit.start_char || data.evidence.end_char !== unit.end_char) throw Error("evidence_invalid_response");
  return data;
}
