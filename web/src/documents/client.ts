import { workbenchFetch } from "../shared/workbenchFetch";
import { snapshot } from "../data";
import { sampleLibraryPage } from "../library/sample";
import type { LibraryDocument, LibraryIdentity, LibrarySource } from "../library/types";
import { readBoundedBytes } from "../shared/readBoundedBytes";
import { MAX_DOCUMENT_BYTES, documentPath, validDocumentReference, type DocumentReference } from "./route";
export { MAX_DOCUMENT_BYTES } from "./route";
export interface DocumentData { readonly schemaVersion: 1; readonly library: LibraryIdentity; readonly document: LibraryDocument; readonly source: LibrarySource; readonly content: { readonly status: "ready" | "unavailable"; readonly text: string | null; readonly charCount: number | null; readonly reason: "saved_content_incomplete" | null } }
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max = 4096): v is string => typeof v === "string" && Array.from(v).length <= max;
const count = (v: unknown) => Number.isSafeInteger(v) && (v as number) >= 0;
const date = (v: unknown) => text(v, 64) && Number.isFinite(Date.parse(v));
export function validateDocument(value: unknown, r: DocumentReference): DocumentData {
  const bad = () => { throw Error("document_invalid_response"); };
  if (!record(value) || value.schemaVersion !== 1 || !record(value.library) || !record(value.document) || !record(value.source) || !record(value.content)) return bad();
  const lib = value.library, doc = value.document, source = value.source, content = value.content;
  if (lib.id !== r.libraryId || lib.mode !== r.mode || !text(lib.label, 512) || !lib.label || !date(lib.capturedAt) || !count(lib.sourceCount) || !count(lib.documentCount)
      || (r.mode === "sample" ? lib.databasePath !== null : !text(lib.databasePath) || !lib.databasePath)
      || doc.id !== r.documentId || doc.checksum !== r.checksum || !text(doc.sourceId, 36) || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(doc.sourceId)
      || !text(doc.sourceTitle, 512) || !text(doc.locator) || !text(doc.contentType, 32) || !date(doc.ingestedAt) || !count(doc.unitCount)
      || source.id !== doc.sourceId || !text(source.title, 512) || !text(source.kind, 32) || !text(source.uri) || !date(source.createdAt) || !count(source.versionCount)) return bad();
  if (content.status === "ready") {
    if (!text(content.text, MAX_DOCUMENT_BYTES) || content.text.length === 0 || content.charCount !== Array.from(content.text).length || content.reason !== null) return bad();
  } else if (content.status !== "unavailable" || content.text !== null || content.charCount !== null || content.reason !== "saved_content_incomplete") return bad();
  return value as unknown as DocumentData;
}
export async function loadDocument(r: DocumentReference, preview: boolean, signal: AbortSignal): Promise<DocumentData> {
  if (!validDocumentReference(r)) throw Error("document_invalid_reference");
  let raw: unknown;
  if (r.mode === "sample") {
    const source = snapshot.sources.find(s => s.documents.some(d => d.id === r.documentId)), doc = source?.documents.find(d => d.id === r.documentId);
    if (!doc || !source) throw Error("document_http_404");
    const content = doc.content;
    const library = sampleLibraryPage({ view: "library", kind: "browse", mode: "sample", resource: "sources", limit: 100, offset: 0 }).library;
    raw = { schemaVersion: 1, library, document: { id: doc.id, sourceId: source.id, sourceTitle: source.title ?? "未命名来源", locator: source.uri, contentType: doc.content_type, checksum: doc.checksum, ingestedAt: doc.ingested_at, unitCount: doc.units.length },
      source: { id: source.id, title: source.title ?? "未命名来源", kind: source.kind, uri: source.uri, createdAt: source.documents[0]?.ingested_at, versionCount: source.documents.length },
      content: typeof content === "string" ? { status: "ready", text: content, charCount: Array.from(content).length, reason: null } : { status: "unavailable", text: null, charCount: null, reason: "saved_content_incomplete" } };
  } else {
    if (preview) throw Error("document_live_disabled");
    const response = await workbenchFetch(documentPath(r), { signal, method: "GET", credentials: "omit", redirect: "error", headers: { accept: "application/json" } });
    if (!response.ok) { await response.body?.cancel(); throw Error(`document_http_${response.status}`); }
    if (!response.headers.get("content-type")?.startsWith("application/json")) throw Error("document_invalid_response");
    raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await readBoundedBytes(response, MAX_DOCUMENT_BYTES)));
  }
  const data = validateDocument(raw, r);
  if (data.content.status === "ready") {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(data.content.text!));
    if (Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("") !== r.checksum) throw Error("document_invalid_response");
  }
  return data;
}
export function documentError(error: unknown) {
  const code = error instanceof Error ? error.message : "";
  if (code === "document_http_409") return "资料库或文档版本不匹配，请从资料列表重新核对。";
  if (code === "document_http_404" || code === "document_http_410") return "此文档版本不可用，请核对引用或本机 D8 运行时。";
  if (code === "document_http_413") return "文档超过读取上限，未展示截断正文。";
  if (code === "document_invalid_response") return "文档响应或全文 checksum 校验未通过。";
  return "文档读取未完成，请检查本机服务后重试。";
}
