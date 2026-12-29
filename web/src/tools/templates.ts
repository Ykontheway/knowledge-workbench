import { absolutePath, validateConfigs, type ConfigData } from "./contracts";
export type Paths = { command: string; entry: string; database: string; library: string };
export function examplePaths(platform: "mac" | "windows"): Paths {
  return platform === "mac" ? { command: "/opt/knowledge/.venv/bin/python", entry: "/opt/knowledge/runtime/entry.py", database: "/opt/knowledge/library.db", library: "d".repeat(64) } : { command: "C:\\Knowledge\\.venv\\Scripts\\python.exe", entry: "C:\\Knowledge\\runtime\\entry.py", database: "C:\\Knowledge\\library.db", library: "d".repeat(64) };
}
export function template(paths: Paths, platform: "mac" | "windows"): ConfigData {
  if (![paths.command, paths.entry, paths.database].every(p => absolutePath(p, platform)) || !/^[a-f0-9]{64}$/.test(paths.library)) throw Error("tool_path_invalid");
  const config = { mcpServers: { knowledge: { type: "stdio" as const, command: paths.command, args: [paths.entry, "--mcp", "--database", paths.database, "--library-id", paths.library] } } };
  return validateConfigs({ schemaVersion: 1, libraryId: paths.library, readOnly: true, mcpAvailable: false, clients: [{ client: "cursor", filename: ".cursor/mcp.json", config }, { client: "claude-code", filename: ".mcp.json", config }] });
}
