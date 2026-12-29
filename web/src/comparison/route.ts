import type { LibraryIdentity } from "../library/types";
import { validDocumentReference } from "../documents/route";
export const MAX_DIFF_BYTES = 2 * 1024 * 1024;
export interface DiffReference { readonly mode: "sample" | "live"; readonly libraryId: string; readonly oldDocumentId: string; readonly newDocumentId: string; readonly oldChecksum: string; readonly newChecksum: string; readonly offset: number }
export type DiffRoute = ({ readonly view: "comparison"; readonly kind: "detail" } & DiffReference) | { readonly view: "comparison"; readonly kind: "invalid" };
export function validDiffReference(r: DiffReference) {
  return [ [r.oldDocumentId,r.oldChecksum], [r.newDocumentId,r.newChecksum] ].every(([documentId,checksum]) => validDocumentReference({ documentId:documentId!,checksum:checksum!,mode:r.mode,libraryId:r.libraryId }))
    && Number.isSafeInteger(r.offset) && r.offset >= 0 && r.offset <= 100000;
}
export function parseDiffRoute(raw: string): DiffRoute {
  const invalid = { view:"comparison",kind:"invalid" } as const;
  const [path="",query="",extra] = raw.replace(/^#/,"").split("?");
  const params = new URLSearchParams(query), pairs = [...params];
  if (!path.startsWith("compare/") || extra !== undefined || pairs.length !== 6 || new Set(pairs.map(([k])=>k)).size!==6 || pairs.some(([k])=>!["mode","old","oldChecksum","newChecksum","library","offset"].includes(k)) || !/^(0|[1-9][0-9]{0,5})$/.test(params.get("offset")??"")) return invalid;
  const r = {mode:params.get("mode") as DiffReference["mode"],libraryId:params.get("library")??"",oldDocumentId:params.get("old")??"",newDocumentId:path.slice(8),oldChecksum:params.get("oldChecksum")??"",newChecksum:params.get("newChecksum")??"",offset:Number(params.get("offset"))};
  return validDiffReference(r) ? {view:"comparison",kind:"detail",...r} : invalid;
}
export function diffHash(old: {id:string;checksum:string}, next: {id:string;checksum:string}, library: Pick<LibraryIdentity,"id"|"mode">, offset=0) {
  const r = {oldDocumentId:old.id,newDocumentId:next.id,oldChecksum:old.checksum,newChecksum:next.checksum,mode:library.mode,libraryId:library.id,offset};
  if (!validDiffReference(r)) throw Error("diff_invalid_reference");
  return `#compare/${next.id}?${new URLSearchParams({mode:library.mode,old:old.id,oldChecksum:old.checksum,newChecksum:next.checksum,library:library.id,offset:String(offset)})}`;
}
export function diffPath(r: DiffReference,limit=10) {
  if (!validDiffReference(r) || r.mode!=="live" || !Number.isInteger(limit) || limit<1 || limit>100) throw Error("diff_invalid_reference");
  return `/v1/workbench/diff/${r.newDocumentId}?${new URLSearchParams({old_document_id:r.oldDocumentId,old_checksum:r.oldChecksum,new_checksum:r.newChecksum,library_id:r.libraryId,limit:String(limit),offset:String(r.offset)})}`;
}
