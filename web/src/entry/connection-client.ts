import { workbenchFetch } from "../shared/workbenchFetch";
import { readBoundedBytes } from "../shared/readBoundedBytes";
import { CONNECTION_STATES, type ConnectionReport } from "./connection-types";
import { CAPABILITY_STATES, parseRuntimeDiagnostic } from "./diagnostic-types";

export async function checkConnection(signal: AbortSignal): Promise<ConnectionReport> {
  const response = await workbenchFetch("/__workbench/status", {
    method: "GET", headers: { accept: "application/json" }, credentials: "omit", redirect: "error", signal,
  });
  if (!response.ok || !response.headers.get("content-type")?.startsWith("application/json")) {
    throw new Error("connection_gateway_unavailable");
  }
  const bytes = await readBoundedBytes(response, 16 * 1024);
  const report: unknown = JSON.parse(new TextDecoder().decode(bytes));
  if (!report || typeof report !== "object") throw new Error("invalid_connection_report");
  const value = report as Record<string, unknown>;
  if (!CONNECTION_STATES.includes(value.state as ConnectionReport["state"]) ||
      typeof value.checkedAt !== "string" || !Number.isFinite(Date.parse(value.checkedAt)) ||
      !(value.backendVersion === null || (typeof value.backendVersion === "string" && /^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(value.backendVersion))) ||
      !(value.serviceOrigin === null || (typeof value.serviceOrigin === "string" && /^http:\/\/(127\.0\.0\.1|\[::1\]):[1-9]\d{0,4}$/.test(value.serviceOrigin)))) {
    throw new Error("invalid_connection_report");
  }
  if (value.state === "ready" && (value.backendVersion !== "0.1.0" || !value.serviceOrigin)) {
    throw new Error("invalid_connection_report");
  }
  if (value.capabilities !== undefined) {
    const capabilities = value.capabilities as Record<string, unknown> | null;
    if (!capabilities || typeof capabilities !== "object" ||
        !["managementRead", "lexicalContext"].every(key => CAPABILITY_STATES.includes(capabilities[key] as typeof CAPABILITY_STATES[number]))) throw new Error("invalid_capabilities");
  }
  if (value.runtime !== undefined && value.runtime !== null && !parseRuntimeDiagnostic(value.runtime)) throw new Error("invalid_runtime_report");
  return { state: value.state, backendVersion: value.backendVersion, serviceOrigin: value.serviceOrigin, checkedAt: value.checkedAt,
    capabilities: value.capabilities, runtime: parseRuntimeDiagnostic(value.runtime) } as ConnectionReport;
}
