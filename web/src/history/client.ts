import { workbenchFetch } from "../shared/workbenchFetch";
import type { DocumentReference } from "../documents/route";
import { validDocumentReference } from "../documents/route";
import type { LibraryIdentity } from "../library/types";
import { readBoundedBytes } from "../shared/readBoundedBytes";
import raw from "./sample.generated.json";
export const MAX_HISTORY_BYTES = 2 * 1024 * 1024;
export type Relation = "current" | "historical" | "unpublished";
export type HistoryResource = "versions" | "units" | "lineage";
export interface HistoryRequest extends DocumentReference { readonly resource: HistoryResource; readonly lineageId?: string; readonly limit: number; readonly offset: number }
export interface VersionItem { readonly documentId: string; readonly sourceId: string; readonly checksum: string; readonly ingestedAt: string; readonly publishedAt: string | null; readonly relation: Relation }
export interface UnitItem extends VersionItem { readonly unitId: string; readonly lineageId: string; readonly ordinal: number; readonly heading: string; readonly contentHash: string; readonly status: "active" | "stale" | "superseded" | "deleted" | null }
export interface HistoryData {
  readonly schemaVersion: 1; readonly library: LibraryIdentity; readonly documentId: string; readonly checksum: string; readonly sourceId: string;
  readonly resource: HistoryResource; readonly lineageId: string | null; readonly headDocumentId: string | null; readonly relation: Relation;
  readonly headPublishedAt: string | null; readonly headReverted: boolean;
  readonly items: readonly (VersionItem | UnitItem)[]; readonly limit: number; readonly offset: number; readonly total: number;
}
const uuid = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const hash = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max: number): v is string => typeof v === "string" && Array.from(v).length <= max;
const date = (v: unknown): v is string => text(v, 64) && Number.isFinite(Date.parse(v));
const count = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const relation = (v: unknown) => ["current", "historical", "unpublished"].includes(String(v));
export function validHistoryRequest(r: HistoryRequest) {
  return validDocumentReference(r) && ["versions", "units", "lineage"].includes(r.resource)
    && (r.resource === "lineage" ? uuid(r.lineageId) : r.lineageId === undefined)
    && count(r.limit) && r.limit >= 1 && r.limit <= 100 && count(r.offset) && r.offset <= 100000;
}
export function historyPath(r: HistoryRequest) {
  if (!validHistoryRequest(r) || r.mode !== "live") throw Error("history_invalid_reference");
  const params = new URLSearchParams({ checksum: r.checksum, library_id: r.libraryId, resource: r.resource, limit: String(r.limit), offset: String(r.offset) });
  if (r.lineageId) params.set("lineage_id", r.lineageId);
  return `/v1/workbench/history/${r.documentId}?${params}`;
}
export function validateHistory(value: unknown, r: HistoryRequest): HistoryData {
  const bad = () => { throw Error("history_invalid_response"); };
  if (!record(value) || value.schemaVersion !== 1 || !record(value.library) || !Array.isArray(value.items)) return bad();
  const lib = value.library;
  if (lib.id !== r.libraryId || lib.mode !== r.mode || !text(lib.label,512) || !lib.label || !date(lib.capturedAt)
    || !count(lib.sourceCount) || !count(lib.documentCount) || (r.mode === "sample" ? lib.databasePath !== null : !text(lib.databasePath,4096) || !lib.databasePath)
    || value.documentId !== r.documentId || value.checksum !== r.checksum || value.resource !== r.resource || value.lineageId !== (r.lineageId ?? null)
    || !uuid(value.sourceId) || !relation(value.relation) || typeof value.headReverted !== "boolean"
    || (value.headDocumentId !== null && !uuid(value.headDocumentId)) || (value.headPublishedAt !== null && !date(value.headPublishedAt))
    || (value.headDocumentId === null) !== (value.headPublishedAt === null) || (value.headDocumentId === null && value.headReverted)
    || (value.relation === "current") !== (value.headDocumentId === r.documentId) || (value.headDocumentId === null && value.relation !== "unpublished")
    || value.limit !== r.limit || value.offset !== r.offset || !count(value.total) || value.items.length !== Math.min(r.limit, Math.max(0, value.total - r.offset))) return bad();
  const ids = new Set<string>();
  for (const item of value.items) {
    if (!record(item) || !uuid(item.documentId) || item.sourceId !== value.sourceId || !hash(item.checksum) || !date(item.ingestedAt)
      || (item.publishedAt !== null && !date(item.publishedAt)) || !relation(item.relation)
      || (item.relation === "current") !== (item.documentId === value.headDocumentId) || (item.relation === "unpublished") !== (item.publishedAt === null)
      || (item.documentId === r.documentId && item.checksum !== r.checksum)) return bad();
    let id = item.documentId;
    if (r.resource !== "versions") {
      if (!uuid(item.unitId) || !uuid(item.lineageId) || !hash(item.contentHash) || !count(item.ordinal) || !text(item.heading,512)
        || (r.resource === "units" && item.documentId !== r.documentId) || (r.resource === "lineage" && item.lineageId !== r.lineageId)
        || (item.relation === "current" ? !["active", "stale"].includes(String(item.status)) : item.relation === "historical" ? !["superseded", "deleted"].includes(String(item.status)) : item.status !== null)) return bad();
      id = item.unitId;
    }
    if (ids.has(id)) return bad(); ids.add(id);
  }
  return value as unknown as HistoryData;
}
export async function loadHistory(r: HistoryRequest, preview: boolean, signal: AbortSignal): Promise<HistoryData> {
  if (!validHistoryRequest(r)) throw Error("history_invalid_reference");
  let value: unknown;
  if (r.mode === "sample") {
    const packet = raw.packets.find(p => p.documentId === r.documentId && p.resource === r.resource && p.lineageId === (r.lineageId ?? null));
    if (!packet) throw Error("history_http_404");
    value = { ...packet, limit: r.limit, offset: r.offset, items: packet.items.slice(r.offset, r.offset + r.limit) };
  } else {
    if (preview) throw Error("history_live_disabled");
    const response = await workbenchFetch(historyPath(r), { signal, method: "GET", credentials: "omit", redirect: "error", headers: { accept: "application/json" } });
    if (!response.ok) { await response.body?.cancel(); throw Error(`history_http_${response.status}`); }
    if (!response.headers.get("content-type")?.startsWith("application/json")) throw Error("history_invalid_response");
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await readBoundedBytes(response, MAX_HISTORY_BYTES)));
  }
  return validateHistory(value, r);
}
export function historyError(error: unknown) {
  const code = error instanceof Error ? error.message : "";
  if (code === "history_http_409") return "资料库、版本或历史记录已变化，请重新核对。";
  if (["history_http_404", "history_http_410"].includes(code)) return "历史版本或跨版本线索不可用，请核对引用。";
  if (code === "history_http_413") return "历史记录超过读取上限。";
  if (code === "history_invalid_response") return "历史响应的身份、版本或状态校验未通过。";
  return "历史读取未完成，请检查本机 D9 服务后重试。";
}
