import type { EvidenceDTO } from "../management/types";
import { validateManagementResponse } from "../management/validation";
import type { LibraryIdentity } from "../library/types";
import type { EvidenceReference } from "./route";

export const MAX_EVIDENCE_BYTES = 2 * 1024 * 1024;
export interface EvidenceData {
  readonly schemaVersion: 1; readonly library: LibraryIdentity;
  readonly document: { readonly id: string; readonly sourceId: string; readonly sourceTitle: string; readonly locator: string;
    readonly contentType: string; readonly checksum: string; readonly ingestedAt: string };
  readonly sectionPath: readonly string[]; readonly unitStatus: "active" | "stale" | "superseded" | "deleted";
  readonly evidence: EvidenceDTO;
}
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max: number): v is string => typeof v === "string" && Array.from(v).length <= max;
const date = (v: unknown) => typeof v === "string" && v.length <= 64 && Number.isFinite(Date.parse(v));
const count = (v: unknown) => Number.isSafeInteger(v) && (v as number) >= 0;
export function validateEvidence(value: unknown, expected: EvidenceReference): EvidenceData {
  const bad = () => { throw Error("evidence_invalid_response"); };
  if (!record(value) || value.schemaVersion !== 1 || !record(value.library) || !record(value.document)) return bad();
  const lib = value.library, doc = value.document;
  if (lib.id !== expected.libraryId || lib.mode !== expected.mode || !text(lib.label, 512) || !lib.label || !date(lib.capturedAt)
      || !count(lib.sourceCount) || !count(lib.documentCount) || (expected.mode === "sample" ? lib.databasePath !== null : !text(lib.databasePath, 4096) || !lib.databasePath)
      || !text(doc.sourceTitle, 512) || !text(doc.locator, 4096) || !text(doc.contentType, 32) || !date(doc.ingestedAt)
      || !["active", "stale", "superseded", "deleted"].includes(String(value.unitStatus))
      || !Array.isArray(value.sectionPath) || value.sectionPath.length > 32 || !value.sectionPath.every(part => text(part, 512))) return bad();
  let evidence: EvidenceDTO;
  try { evidence = validateManagementResponse("GetEvidenceResponse", value.evidence) as EvidenceDTO; } catch { return bad(); }
  if (evidence.unit_id !== expected.unitId || evidence.document_id !== expected.documentId || evidence.document_checksum !== expected.checksum
      || doc.id !== evidence.document_id || doc.checksum !== evidence.document_checksum || doc.sourceId !== evidence.source_id
      || Array.from(evidence.text).length !== evidence.end_char - evidence.start_char || evidence.revision_ids.length === 0) return bad();
  return value as unknown as EvidenceData;
}
