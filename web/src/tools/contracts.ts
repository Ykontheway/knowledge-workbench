import { validLibrary, validId } from "../tasks/contracts";
export type Client = "cursor" | "claude-code";
export type ClientConfig = { mcpServers: { knowledge: { type: "stdio"; command: string; args: string[] } } };
export type ConfigData = { schemaVersion: 1; libraryId: string; mcpAvailable: boolean; readOnly: true; clients: { client: Client; filename: string; config: ClientConfig }[] };
export type ClientStatus = { schemaVersion: 1; libraryId: string; scope: "host-executable-check"; clientVerified: false; clients: { client: Client; installed: boolean }[] };
export type Diagnosis = { schemaVersion: 1; scope: "host-stdio"; clientVerified: false; status: "passed" | "failed"; libraryId: string; tools: string[]; checks: string[]; checkedAt: string; error: string | null; hitCount?: number; task?: { taskId: string; taskRevision: number; handoffSha256: string; document: { id: string; checksum: string; sourceId: string } } | null };
export const toolNames = ["search", "build_context", "get_evidence", "get_lineage", "compare_documents", "get_task_handoff"];
export function absolutePath(value: unknown, platform: "mac" | "windows"): value is string {
  if (typeof value !== "string" || value.length > 2048 || /[\x00-\x1f\x7f]/.test(value) || value !== value.trim() || value.split(/[\\/]/).some(p => p === "." || p === "..")) return false;
  return platform === "windows" ? /^[A-Za-z]:[\\/]/.test(value) && !/[<>"|?*]/.test(value) && !value.slice(2).includes(":") : value.startsWith("/") && !value.startsWith("//");
}
export function validateConfigs(raw: unknown): ConfigData {
  const v = raw as ConfigData;
  if (!v || v.schemaVersion !== 1 || !validLibrary(v.libraryId) || typeof v.mcpAvailable !== "boolean" || v.readOnly !== true || !Array.isArray(v.clients) || v.clients.length !== 2 || new Set(v.clients.map(c => c.client)).size !== 2) throw Error("tool_response_invalid");
  for (const client of v.clients) {
    const config = client.config?.mcpServers?.knowledge;
    if (!["cursor", "claude-code"].includes(client.client) || client.filename !== (client.client === "cursor" ? ".cursor/mcp.json" : ".mcp.json") || !config || config.type !== "stdio" || typeof config.command !== "string" || !Array.isArray(config.args) || !config.args.every(a => typeof a === "string" && a.length <= 2048 && !/[\x00-\x1f\x7f]/.test(a)) ||
        !(absolutePath(config.command, "mac") || absolutePath(config.command, "windows")) || ![5, 6, 7].includes(config.args.length)) throw Error("tool_response_invalid");
    if (config.args.length === 7) {
      const args = config.args;
      if (args[0] !== "--mcp-installed" || args[1] !== "--installation" || !(absolutePath(args[2], "mac") || absolutePath(args[2], "windows")) || args[3] !== "--database" || !(absolutePath(args[4], "mac") || absolutePath(args[4], "windows")) || args[5] !== "--library-id" || args[6] !== v.libraryId) throw Error("tool_response_invalid");
      continue;
    }
    const args = config.args.slice(-5); if (args[0] !== "--mcp" || args[1] !== "--database" || !(absolutePath(args[2], "mac") || absolutePath(args[2], "windows")) || args[3] !== "--library-id" || args[4] !== v.libraryId || (config.args.length === 6 && !(absolutePath(config.args[0], "mac") || absolutePath(config.args[0], "windows")))) throw Error("tool_response_invalid");
  }
  return v;
}
export function validateDiagnosis(raw: unknown, library: string, taskId?: string, revision?: number): Diagnosis {
  const v = raw as Diagnosis;
  if (!v || v.schemaVersion !== 1 || v.scope !== "host-stdio" || v.clientVerified !== false || v.libraryId !== library || !["passed", "failed"].includes(v.status) || !Array.isArray(v.tools) || v.tools.length > 10 || v.tools.some(t => !toolNames.includes(t)) || !Array.isArray(v.checks) || v.checks.length > 20 || v.checks.some(c => typeof c !== "string" || !/^[a-z/_0-9]+$/.test(c)) || !Number.isFinite(Date.parse(v.checkedAt)) || !(v.error === null || (typeof v.error === "string" && /^[a-z_]{1,80}$/.test(v.error)))) throw Error("tool_response_invalid");
  if (v.status === "passed" && (v.error !== null || new Set(v.tools).size !== 6 || !v.checks.includes("initialize") || !v.checks.includes("search") || !Number.isSafeInteger(v.hitCount) || v.hitCount! < 0)) throw Error("tool_response_invalid");
  if (v.status === "passed" && taskId && (!v.task || v.task.taskId !== taskId || v.task.taskRevision !== revision || !validLibrary(v.task.handoffSha256) || !validId(v.task.document.id) || !validLibrary(v.task.document.checksum) || !validId(v.task.document.sourceId))) throw Error("tool_response_invalid");
  return v;
}
