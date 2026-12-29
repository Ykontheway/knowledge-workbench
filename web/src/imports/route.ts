export type ImportRoute = { view: "import"; kind: "browse"; mode: "sample" | "live" } | { view: "import"; kind: "invalid" };
export function parseImportRoute(raw: string): ImportRoute {
  const [path, query = "", extra] = raw.replace(/^#/, "").split("?");
  const params = [...new URLSearchParams(query)];
  if (path !== "import" || extra !== undefined || params.length > 1 || (params.length === 1 && (params[0]?.[0] !== "mode" || !["sample", "live"].includes(params[0][1])))) return { view: "import", kind: "invalid" };
  return { view: "import", kind: "browse", mode: params[0]?.[1] === "live" ? "live" : "sample" };
}
