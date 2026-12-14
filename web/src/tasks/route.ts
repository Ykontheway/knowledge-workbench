export type TaskRoute = { view: "tasks"; kind: "browse"; mode: "sample" | "live" } | { view: "tasks"; kind: "invalid" };
export function parseTaskRoute(raw: string): TaskRoute {
  const [path, query = "", extra] = raw.replace(/^#/, "").split("?");
  const params = [...new URLSearchParams(query)];
  if (path !== "tasks" || extra !== undefined || params.length > 1 || (params.length === 1 && (params[0]?.[0] !== "mode" || !["sample", "live"].includes(params[0][1])))) return { view: "tasks", kind: "invalid" };
  return { view: "tasks", kind: "browse", mode: params[0]?.[1] === "live" ? "live" : "sample" };
}
