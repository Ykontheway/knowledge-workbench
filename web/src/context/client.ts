import { workbenchFetch } from "../shared/workbenchFetch";
import type { LibraryIdentity } from "../library/types";
import { readBoundedBytes } from "../shared/readBoundedBytes";
import { MAX_CONTEXT_BYTES, validateParameters, validateContext, verifyContextHashes, type ContextParameters } from "./contracts";
export async function contextLive(parameters: ContextParameters, library: LibraryIdentity, preview: boolean, signal: AbortSignal) {
  if (preview || library.mode !== "live") throw Error("context_live_disabled");
  parameters = validateParameters(parameters);
  const response = await workbenchFetch("/v1/workbench/context", { method: "POST", signal, credentials: "omit", redirect: "error",
    headers: { "Content-Type": "application/json", "X-Knowledge-Library": library.id, "X-Knowledge-Intent": "knowledge-context" }, body: JSON.stringify(parameters) });
  if (!response.ok) { await response.body?.cancel(); throw Error(`context_http_${response.status}`); }
  if (!response.headers.get("content-type")?.startsWith("application/json")) throw Error("context_invalid_response");
  const raw: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await readBoundedBytes(response, MAX_CONTEXT_BYTES)));
  return verifyContextHashes(validateContext(raw, parameters, "live", library.id));
}
export function contextError(error: unknown) {
  const code = error instanceof Error ? error.message : "";
  if (code === "context_invalid_parameters" || code === "search_invalid_query") return "请输入 1—2000 字符的单行查询；字符预算为 0—16000，证据上限为 1—5 的整数。";
  if (code === "context_http_409" || code === "library_http_409") return "资料库或证据版本已变化，请重新检查资料库后预览。";
  if (/http_40[13]$/.test(code)) return "上下文请求未获授权，请检查本机启动配置。";
  if (code === "context_http_404") return "服务缺少 D11 上下文接口，请使用当前工作台运行时。";
  if (code === "context_http_413") return "上下文超过响应上限，请缩小字符预算后重试。";
  if (code === "context_invalid_response") return "上下文响应、原文或版本校验未通过，本次结果未确认。";
  return "上下文生成未完成，请检查本机服务后重试。此状态不能判定为无匹配。";
}
