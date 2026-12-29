import type { LibraryDocument, LibraryIdentity } from "../library/types";
import { SAMPLE_LIBRARY_ID } from "../evidence/route";
export const MAX_DOCUMENT_BYTES = 2 * 1024 * 1024;
export interface DocumentReference { readonly mode: "sample" | "live"; readonly documentId: string; readonly checksum: string; readonly libraryId: string }
export type DocumentRoute = ({ readonly view: "document"; readonly kind: "detail" } & DocumentReference) | { readonly view: "document"; readonly kind: "invalid" };
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const hash = /^[a-f0-9]{64}$/;
export function validDocumentReference(r: DocumentReference) { return ["sample", "live"].includes(r.mode) && uuid.test(r.documentId) && hash.test(r.checksum) && (r.mode === "sample" ? r.libraryId === SAMPLE_LIBRARY_ID : hash.test(r.libraryId)); }
export function parseDocumentRoute(raw: string): DocumentRoute {
  const invalid = { view: "document", kind: "invalid" } as const;
  const [path = "", query = "", extra] = raw.replace(/^#/, "").split("?");
  const pairs = [...new URLSearchParams(query)];
  if (!path.startsWith("document/") || extra !== undefined || pairs.length !== 3 || new Set(pairs.map(([key]) => key)).size !== 3 || pairs.some(([key]) => !["mode", "checksum", "library"].includes(key))) return invalid;
  const params = new URLSearchParams(query), r = { documentId: path.slice(9), mode: params.get("mode") as DocumentReference["mode"], checksum: params.get("checksum") ?? "", libraryId: params.get("library") ?? "" };
  return validDocumentReference(r) ? { view: "document", kind: "detail", ...r } : invalid;
}
export function documentHash(doc: Pick<LibraryDocument, "id" | "checksum">, library: Pick<LibraryIdentity, "id" | "mode">) {
  if (!validDocumentReference({ documentId: doc.id, checksum: doc.checksum, mode: library.mode, libraryId: library.id })) throw Error("document_invalid_reference");
  return `#document/${doc.id}?${new URLSearchParams({ mode: library.mode, checksum: doc.checksum, library: library.id })}`;
}
export function documentPath(r: DocumentReference) {
  if (!validDocumentReference(r) || r.mode !== "live") throw Error("document_invalid_reference");
  return `/v1/workbench/documents/${r.documentId}?${new URLSearchParams({ checksum: r.checksum, library_id: r.libraryId })}`;
}
