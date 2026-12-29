import type { SearchHit } from "../search/contracts";
import type { LibraryIdentity } from "../library/types";

export type EvidenceMode = "sample" | "live";
export interface EvidenceReference {
  readonly mode: EvidenceMode; readonly unitId: string; readonly documentId: string;
  readonly checksum: string; readonly libraryId: string;
}
export type EvidenceRoute = ({ readonly view: "evidence"; readonly kind: "detail" } & EvidenceReference)
  | { readonly view: "evidence"; readonly kind: "invalid" };
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const hash = /^[a-f0-9]{64}$/;
export const SAMPLE_LIBRARY_ID = "knowledge-public-snapshot-v1";
export function validReference(value: EvidenceReference): boolean {
  return ["live", "sample"].includes(value.mode) && uuid.test(value.unitId) && uuid.test(value.documentId) && hash.test(value.checksum)
    && (value.mode === "live" ? hash.test(value.libraryId) : value.libraryId === SAMPLE_LIBRARY_ID);
}
export function parseEvidenceRoute(raw: string): EvidenceRoute {
  const invalid = { view: "evidence", kind: "invalid" } as const;
  const [path, query = "", extra] = raw.replace(/^#/, "").split("?");
  if (extra !== undefined || !path?.startsWith("evidence/")) return invalid;
  const params = new URLSearchParams(query), pairs = [...params];
  if (pairs.length !== 4 || new Set(pairs.map(([key]) => key)).size !== 4 || pairs.some(([key]) => !["mode", "document", "checksum", "library"].includes(key))) return invalid;
  const reference = { mode: params.get("mode") as EvidenceMode, unitId: path.slice(9), documentId: params.get("document") ?? "",
    checksum: params.get("checksum") ?? "", libraryId: params.get("library") ?? "" };
  return validReference(reference) ? { view: "evidence", kind: "detail", ...reference } : invalid;
}
export function evidenceHash(hit: Pick<SearchHit, "unitId" | "documentId" | "checksum">, library: Pick<LibraryIdentity, "id" | "mode">): string {
  const reference = { ...hit, mode: library.mode, libraryId: library.id };
  if (!validReference(reference)) throw Error("evidence_invalid_reference");
  return `#evidence/${hit.unitId}?${new URLSearchParams({ mode: library.mode, document: hit.documentId, checksum: hit.checksum, library: library.id })}`;
}
export function evidencePath(reference: EvidenceReference): string {
  if (!validReference(reference) || reference.mode !== "live") throw Error("evidence_invalid_reference");
  return `/v1/workbench/evidence/${reference.unitId}?${new URLSearchParams({ document_id: reference.documentId, checksum: reference.checksum, library_id: reference.libraryId })}`;
}
