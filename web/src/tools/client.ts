import { workbenchFetch } from "../shared/workbenchFetch";
import { checkConnection } from "../entry/connection-client";
import { readBoundedBytes } from "../shared/readBoundedBytes";
import { validateConfigs, validateDiagnosis, type ClientStatus, type ConfigData, type Diagnosis } from "./contracts";
async function json(response: Response): Promise<unknown> {
  if (!response.ok) { await response.body?.cancel(); throw Error(`tool_http_${response.status}`); }
  if (!response.headers.get("content-type")?.startsWith("application/json")) throw Error("tool_response_invalid");
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await readBoundedBytes(response, 256 * 1024)));
}
export async function toolConfig(preview: boolean, signal: AbortSignal): Promise<ConfigData> {
  if (preview) throw Error("tool_live_disabled");
  const connection = await checkConnection(signal); if (connection.state !== "ready") throw Error("tool_connection_unavailable");
  return validateConfigs(await json(await workbenchFetch("/v1/workbench/tools/config", { signal, credentials: "omit", redirect: "error" })));
}
export async function clientStatus(preview: boolean, library: string, signal: AbortSignal): Promise<ClientStatus> {
  if (preview) throw Error("tool_live_disabled");
  const v = await json(await workbenchFetch("/v1/workbench/tools/clients", { signal, credentials: "omit", redirect: "error" })) as ClientStatus;
  if (!v || v.schemaVersion !== 1 || v.libraryId !== library || v.scope !== "host-executable-check" || v.clientVerified !== false || !Array.isArray(v.clients) || v.clients.length !== 2 || new Set(v.clients.map(c => c.client)).size !== 2 || v.clients.some(c => !["cursor", "claude-code"].includes(c.client) || typeof c.installed !== "boolean")) throw Error("tool_response_invalid");
  return v;
}
export async function diagnose(config: ConfigData, query: string, preview: boolean, signal: AbortSignal, taskId?: string, revision?: number): Promise<Diagnosis> {
  if (preview) throw Error("tool_live_disabled");
  if (!config.mcpAvailable || !query.trim() || query.length > 256 || /[\x00-\x1f]/.test(query)) throw Error("tool_diagnose_invalid");
  return validateDiagnosis(await json(await workbenchFetch("/v1/workbench/tools/diagnose", { method: "POST", signal, credentials: "omit", redirect: "error", headers: { "Content-Type": "application/json", "X-Knowledge-Intent": "mcp-diagnose", "X-Knowledge-Library": config.libraryId }, body: JSON.stringify({ query, ...(taskId ? { taskId, revision } : {}) }) })), config.libraryId, taskId, revision);
}
export function toolError(error: unknown): string {
  const code = error instanceof Error ? error.message : "";
  if (code === "tool_http_409") return "资料库或任务版本已变化，或已有诊断在运行。请重新读取后再诊断。";
  if (code === "tool_http_401" || code === "tool_http_403") return "本机工具接口未获授权，请检查启动配置和来源。";
  if (code === "tool_diagnose_invalid") return "请使用已安装 MCP 依赖的本机运行时，并填写非空查询（最多 256 字）。";
  if (code === "tool_connection_unavailable") return "本机服务未就绪，请先检查连接。";
  return "配置或诊断结果尚未确认，请检查 D16 运行时并重新读取。";
}
