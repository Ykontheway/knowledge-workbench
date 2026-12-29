import { workbenchFetch } from "../shared/workbenchFetch";
import { loadLibraryPage } from "../library/client";
import type { LibraryIdentity } from "../library/types";
import { readBoundedBytes } from "../shared/readBoundedBytes";
import { MAX_SEARCH_BYTES, validateQuery, validateSearch } from "./contracts";

export async function searchLibraryIdentity(preview: boolean, signal: AbortSignal): Promise<LibraryIdentity> {
  if (preview) throw Error("search_live_disabled");
  return (await loadLibraryPage({ view: "library", kind: "browse", mode: "live", resource: "sources", limit: 1, offset: 0 }, false, signal)).library;
}
export async function searchLive(query: string, library: LibraryIdentity, preview: boolean, signal: AbortSignal) {
  if (preview || library.mode !== "live") throw Error("search_live_disabled");
  query = validateQuery(query);
  const response = await workbenchFetch("/v1/workbench/search", { method: "POST", signal, credentials: "omit", redirect: "error",
    headers: { "Content-Type": "application/json", "X-Knowledge-Library": library.id, "X-Knowledge-Intent": "knowledge-search" }, body: JSON.stringify({ query }) });
  if (!response.ok) { await response.body?.cancel(); throw Error(`search_http_${response.status}`); }
  if (!response.headers.get("content-type")?.startsWith("application/json")) throw Error("search_invalid_response");
  const value: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await readBoundedBytes(response, MAX_SEARCH_BYTES)));
  return validateSearch(value, query, "live", library.id);
}
export function searchError(error: unknown) {
  const code = error instanceof Error ? error.message : "";
  if (code === "search_invalid_query") return "请输入 1—2000 字符的查询文字，不包含换行或控制字符。";
  if (code === "search_http_409" || code === "library_http_409") return "资料库绑定已变化，请重新启动工作台后检查。";
  if (/_(?:http_40[13]|connection_unauthorized)$/.test(code)) return "检索未获授权，请检查本机启动配置。";
  if (code === "search_http_404") return "服务缺少 D6 检索接口，请使用当前工作台运行时。";
  if (code === "search_invalid_response" || error instanceof SyntaxError) return "检索响应格式不匹配，本次结果未确认。";
  return "查询未完成，请检查本机服务后重试。此状态不能判定为无结果。";
}
