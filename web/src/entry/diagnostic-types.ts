export const CAPABILITY_STATES = ["available", "unavailable", "unknown"] as const;
export type CapabilityState = typeof CAPABILITY_STATES[number];
export type Capabilities = Readonly<Record<"managementRead" | "lexicalContext", CapabilityState>>;
export interface RuntimeDiagnostic {
  readonly schemaVersion: 1;
  readonly status: "ready" | "blocked";
  readonly pythonVersion: string;
  readonly packageVersion: string | null;
  readonly platform: "linux" | "darwin" | "win32";
  readonly architecture: string;
  readonly frozen: boolean;
  readonly checks: Readonly<Record<"python" | "package" | "api" | "fts5" | "mcp", "ready" | "missing" | "incompatible">>;
}

export function parseRuntimeDiagnostic(value: unknown): RuntimeDiagnostic | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const version = (x: unknown) => typeof x === "string" && /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(x);
  if (v.schemaVersion !== 1 || !["ready", "blocked"].includes(v.status as string) || !version(v.pythonVersion) ||
      !(v.packageVersion === null || version(v.packageVersion)) || !["linux", "darwin", "win32"].includes(v.platform as string) ||
      typeof v.architecture !== "string" || !/^(arm64|aarch64|x86_64|amd64|x64|i386|i686|x86)$/.test(v.architecture) ||
      typeof v.frozen !== "boolean" || !v.checks || typeof v.checks !== "object") return null;
  const checks = v.checks as RuntimeDiagnostic["checks"];
  if (!["python", "package", "api", "fts5", "mcp"].every(key => ["ready", "missing", "incompatible"].includes(checks[key as keyof typeof checks]))) return null;
  const passed = [checks.python, checks.package, checks.api, checks.fts5].every(state => state === "ready");
  if ((v.status === "ready") !== passed || (checks.package === "ready" && v.packageVersion !== "0.1.0")) return null;
  return { schemaVersion: 1, status: v.status as RuntimeDiagnostic["status"], pythonVersion: v.pythonVersion as string,
    packageVersion: v.packageVersion as string | null, platform: v.platform as RuntimeDiagnostic["platform"], architecture: v.architecture,
    frozen: v.frozen, checks: { python: checks.python, package: checks.package, api: checks.api, fts5: checks.fts5, mcp: checks.mcp } };
}
