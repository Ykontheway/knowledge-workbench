import { workbenchFetch } from "../shared/workbenchFetch";
import { checkConnection } from "../entry/connection-client";
import { readBoundedBytes } from "../shared/readBoundedBytes";
import type { LibraryBrowseRoute } from "./route";
import { sampleLibraryPage } from "./sample";
import type { LibraryPageData } from "./types";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown, max = 4096): value is string => typeof value === "string" && value.length <= max;
const count = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const date = (value: unknown): boolean => text(value, 64) && Number.isFinite(Date.parse(value));

export function validateLibraryPage(value: unknown, route: LibraryBrowseRoute): LibraryPageData {
  if (!record(value) || !record(value.library) || !Array.isArray(value.items)) throw new Error("library_invalid_response");
  const library = value.library;
  if (value.schemaVersion !== 1 || value.resource !== route.resource || library.mode !== route.mode ||
      !text(library.id, 128) || !library.id || (route.mode === "live" && !/^[a-f0-9]{64}$/.test(library.id)) ||
      !text(library.label, 512) || !library.label || !date(library.capturedAt) ||
      !(route.mode === "sample" ? library.databasePath === null : text(library.databasePath) && !!library.databasePath) ||
      !count(library.sourceCount) || !count(library.documentCount) || !count(value.total) ||
      value.limit !== route.limit || value.offset !== route.offset || value.sourceId !== (route.sourceId ?? null) ||
      value.items.length !== Math.min(route.limit, Math.max(value.total - route.offset, 0)) ||
      (route.resource === "sources" ? value.total !== library.sourceCount : value.total > library.documentCount)) throw new Error("library_invalid_response");
  const seen = new Set<string>();
  for (const item of value.items) {
    if (!record(item) || !text(item.id, 36) || !uuid.test(item.id) || seen.has(item.id)) throw new Error("library_invalid_response");
    seen.add(item.id);
    if (route.resource === "sources") {
      if (!text(item.title, 512) || !text(item.uri) || !text(item.kind, 64) || !date(item.createdAt) || !count(item.versionCount)) throw new Error("library_invalid_response");
    } else if (!text(item.sourceId, 36) || !uuid.test(item.sourceId) || (route.sourceId && item.sourceId !== route.sourceId) ||
        !text(item.sourceTitle, 512) || !text(item.locator) || !text(item.contentType, 64) || !date(item.ingestedAt) ||
        !text(item.checksum, 64) || !/^[a-f0-9]{64}$/.test(item.checksum) || !count(item.unitCount)) throw new Error("library_invalid_response");
  }
  return value as unknown as LibraryPageData;
}

export async function loadLibraryPage(route: LibraryBrowseRoute, preview: boolean, signal: AbortSignal): Promise<LibraryPageData> {
  if (route.mode === "sample") return validateLibraryPage(sampleLibraryPage(route), route);
  if (preview) throw new Error("library_live_disabled");
  const connection = await checkConnection(signal);
  if (connection.state !== "ready") throw new Error(`library_connection_${connection.state}`);
  const query = new URLSearchParams({ limit: String(route.limit), offset: String(route.offset) });
  if (route.sourceId) query.set("source_id", route.sourceId);
  const response = await workbenchFetch(`/v1/workbench/library/${route.resource}?${query}`, {
    method: "GET", credentials: "omit", redirect: "error", headers: { accept: "application/json" }, signal,
  });
  if (!response.ok) { await response.body?.cancel(); throw new Error(`library_http_${response.status}`); }
  if (!response.headers.get("content-type")?.startsWith("application/json")) throw new Error("library_invalid_response");
  return validateLibraryPage(JSON.parse(new TextDecoder().decode(await readBoundedBytes(response, 1024 * 1024))), route);
}

export function libraryErrorMessage(error: unknown): string {
  const code = error instanceof Error ? error.message : "";
  if (code === "library_connection_unconfigured") return "尚未配置本机连接，请使用 pnpm dev:local 启动当前工作台。";
  if (code === "library_connection_unauthorized" || /library_http_40[13]/.test(code)) return "资料库读取未获授权，请检查服务启动配置。";
  if (code === "library_http_404") return "列表接口或选定来源不存在，请确认使用当前 D3 工作台运行时。";
  if (code === "library_http_409") return "绑定的资料库已被替换，请重启本机工作台。";
  if (code === "library_connection_incompatible") return "服务版本不匹配，请使用 knowledge-ykforward 0.1.0。";
  if (code === "library_source_not_found") return "选定的样例来源不存在，请返回全部来源。";
  if (code === "library_invalid_response" || error instanceof SyntaxError) return "资料库响应格式无效，请重新读取或检查运行时版本。";
  return "暂时无法读取资料库，请检查本机连接后重试。";
}
