import { validId } from "../tasks/contracts";
export type ToolRoute = { view: "tools"; kind: "browse"; mode: "sample" | "live"; taskId?: string; revision?: number } | { view: "tools"; kind: "invalid" };
export function parseToolRoute(raw: string): ToolRoute {
  const invalid = { view: "tools", kind: "invalid" } as const;
  const [path, query = "", extra] = raw.replace(/^#/, "").split("?");
  const pairs = [...new URLSearchParams(query)], params = new URLSearchParams(query);
  if (path !== "tools" || extra !== undefined || new Set(pairs.map(([key]) => key)).size !== pairs.length || pairs.some(([key]) => !["mode", "task", "revision"].includes(key))) return invalid;
  const mode = params.get("mode") ?? "sample", taskId = params.get("task"), rev = params.get("revision");
  if (!["sample", "live"].includes(mode) || (taskId === null) !== (rev === null) || (taskId !== null && (!validId(taskId) || !/^[1-9][0-9]{0,6}$/.test(rev!) || Number(rev) > 1000001))) return invalid;
  return { view: "tools", kind: "browse", mode: mode as "sample" | "live", ...(taskId !== null ? { taskId, revision: Number(rev) } : {}) };
}
