import type { LibraryIdentity } from "../library/types";
import type { SearchMode } from "./route";

export const MAX_QUERY_CHARS = 2000;
export const MAX_SEARCH_BYTES = 64 * 1024;
export interface SearchHit {
  readonly unitId: string; readonly documentId: string; readonly sourceId: string;
  readonly sourceTitle: string; readonly locator: string; readonly checksum: string;
  readonly sectionPath: readonly string[]; readonly excerpt: string; readonly truncated: boolean;
  readonly startChar: number; readonly endChar: number; readonly status: "active"; readonly score: number;
}
export interface SearchData {
  readonly schemaVersion: 1; readonly query: string; readonly mode: "lexical"; readonly scope: "active";
  readonly library: LibraryIdentity; readonly evaluatedAt: string; readonly topK: 5; readonly hits: readonly SearchHit[];
}
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max: number): v is string => typeof v === "string" && Array.from(v).length <= max;
const count = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const uuid = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
const date = (v: unknown): boolean => text(v, 64) && Number.isFinite(Date.parse(v));
export function validateQuery(value: string): string {
  if (!value.trim() || Array.from(value).length > MAX_QUERY_CHARS || /[\u0000-\u001f]/.test(value)) throw Error("search_invalid_query");
  return value.trim();
}
export function validateSearch(value: unknown, query: string, mode: SearchMode, libraryId?: string): SearchData {
  const bad = () => { throw Error("search_invalid_response"); };
  if (!record(value) || !record(value.library) || !Array.isArray(value.hits)) return bad();
  const lib = value.library;
  if (value.schemaVersion !== 1 || value.mode !== "lexical" || value.scope !== "active" || value.query !== query || value.topK !== 5 || !date(value.evaluatedAt) ||
      lib.mode !== mode || !text(lib.id, 128) || !lib.id || (libraryId !== undefined && lib.id !== libraryId) ||
      (mode === "live" && !/^[a-f0-9]{64}$/.test(lib.id)) || !text(lib.label, 512) || !lib.label || !date(lib.capturedAt) ||
      !count(lib.sourceCount) || !count(lib.documentCount) || (mode === "sample" ? lib.databasePath !== null : !text(lib.databasePath, 4096) || !lib.databasePath) || value.hits.length > 5) return bad();
  const ids = new Set<string>();
  for (const hit of value.hits) {
    if (!record(hit) || !uuid(hit.unitId) || !uuid(hit.documentId) || !uuid(hit.sourceId) || ids.has(hit.unitId) || hit.status !== "active" ||
        !text(hit.sourceTitle, 512) || !text(hit.locator, 4096) || !text(hit.checksum, 64) || !/^[a-f0-9]{64}$/.test(hit.checksum) ||
        !Array.isArray(hit.sectionPath) || hit.sectionPath.length > 32 || !hit.sectionPath.every(part => text(part, 512)) ||
        !text(hit.excerpt, 1200) || !hit.excerpt || typeof hit.truncated !== "boolean" || !count(hit.startChar) || !count(hit.endChar) || hit.endChar <= hit.startChar ||
        Array.from(hit.excerpt).length > hit.endChar - hit.startChar || typeof hit.score !== "number" || !Number.isFinite(hit.score)) return bad();
    ids.add(hit.unitId);
  }
  return value as unknown as SearchData;
}
