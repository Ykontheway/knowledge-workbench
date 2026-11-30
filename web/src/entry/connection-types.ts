export const EXPECTED_BACKEND_VERSION = "0.1.0";
export type ConnectionState = "unconfigured" | "ready" | "degraded" | "unauthorized" | "offline" | "incompatible";
export interface ConnectionReport {
  readonly state: ConnectionState;
  readonly backendVersion: string | null;
  readonly serviceOrigin: string | null;
  readonly checkedAt: string;
}
export const CONNECTION_STATES: readonly ConnectionState[] = [
  "unconfigured", "ready", "degraded", "unauthorized", "offline", "incompatible",
];
