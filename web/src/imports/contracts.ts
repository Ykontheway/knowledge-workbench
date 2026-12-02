export const MAX_IMPORT_BYTES = 1024 * 1024;
export const IMPORT_EXTENSIONS = [".md", ".markdown", ".txt"] as const;
export interface ImportLibrary { id: string; mode: "live" | "sample"; label: string; databasePath: string | null; sourceCount: number; documentCount: number; capturedAt: string }
export interface ImportCapability { schemaVersion: 1; enabled: boolean; maxBytes: number; extensions: readonly string[]; library: ImportLibrary }
export interface ImportResult { schemaVersion: 1; status: "completed"; filename: string; bytes: number; library: ImportLibrary; document: { id: string; sourceId: string; checksum: string; contentType: string; unitCount: number; created: boolean; reverted: boolean } }
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const count = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) >= 0;
const text = (v: unknown, max = 4096): v is string => typeof v === "string" && v.length > 0 && v.length <= max;
const uuid = (v: unknown) => text(v, 36) && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
export function validImportFilename(raw: string): boolean {
  const name = raw.normalize("NFC");
  return !!name && new TextEncoder().encode(name).length <= 240 && name === name.trim() && !name.endsWith(".") &&
    !/[<>:"/\\|?*\x00-\x1f\x7f\p{Cf}]/u.test(name) && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name.split(".")[0] ?? "") &&
    IMPORT_EXTENSIONS.some(ext => name.toLowerCase().endsWith(ext));
}
function library(value: unknown, mode: "live" | "sample"): value is ImportLibrary {
  return record(value) && value.mode === mode && text(value.id, 128) && (mode === "sample" || /^[a-f0-9]{64}$/.test(value.id)) &&
    text(value.label, 512) && (mode === "sample" ? value.databasePath === null : text(value.databasePath)) &&
    count(value.sourceCount) && count(value.documentCount) && text(value.capturedAt, 64) && Number.isFinite(Date.parse(value.capturedAt));
}
export function validateCapability(value: unknown, mode: "live" | "sample"): ImportCapability {
  if (!record(value) || value.schemaVersion !== 1 || typeof value.enabled !== "boolean" || value.maxBytes !== MAX_IMPORT_BYTES ||
      !Array.isArray(value.extensions) || value.extensions.join(",") !== IMPORT_EXTENSIONS.join(",") || !library(value.library, mode)) throw Error("import_invalid_response");
  return value as unknown as ImportCapability;
}
export function validateImportResult(value: unknown, expectedLibrary: string, filename: string, mode: "live" | "sample"): ImportResult {
  if (!record(value) || value.schemaVersion !== 1 || value.status !== "completed" || value.filename !== filename.normalize("NFC") ||
      !count(value.bytes) || value.bytes < 1 || value.bytes > MAX_IMPORT_BYTES || !library(value.library, mode) || value.library.id !== expectedLibrary ||
      !record(value.document) || !uuid(value.document.id) || !uuid(value.document.sourceId) || !text(value.document.checksum, 64) ||
      !/^[a-f0-9]{64}$/.test(value.document.checksum) || !["markdown", "text"].includes(String(value.document.contentType)) ||
      !count(value.document.unitCount) || typeof value.document.created !== "boolean" || typeof value.document.reverted !== "boolean") throw Error("import_invalid_response");
  return value as unknown as ImportResult;
}
