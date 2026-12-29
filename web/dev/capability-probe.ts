import type { Capabilities, CapabilityState } from "../src/entry/diagnostic-types.ts";
import { readConnectionJson } from "./connection-json.ts";

export const PROBE_QUERY = "knowledge workbench capability probe";
export async function capabilityProbe(origin: string, key: string, fetcher: typeof fetch, signal: AbortSignal): Promise<CapabilityState> {
  try {
    const response = await fetcher(`${origin}/v1/context`, { method: "POST", signal, redirect: "error",
      headers: { accept: "application/json", "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({ query: PROBE_QUERY, mode: "lexical", top_k: 1, max_chars: 0, max_units: 1 }) });
    if ([400, 401, 403, 404, 405, 503].includes(response.status)) { await response.body?.cancel(); return "unavailable"; }
    if (!response.ok) { await response.body?.cancel(); return "unknown"; }
    const value = await readConnectionJson(response) as Record<string, unknown> | null;
    // 零字符预算不会把用户证据带进诊断响应；只核对执行过 lexical 的协议字段。
    return value?.query === PROBE_QUERY && value.mode === "lexical" && value.max_chars === 0 &&
      value.context_text === "" && value.used_chars === 0 && Array.isArray(value.blocks) && value.blocks.length === 0 &&
      Array.isArray(value.skipped) && Array.isArray(value.missing_vector_ids) ? "available" : "unknown";
  } catch { return "unknown"; }
}
export const unknownCapabilities = (): Capabilities => ({ managementRead: "unknown", lexicalContext: "unknown" });
