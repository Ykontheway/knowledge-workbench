export type ContextMode = "sample" | "live";
export type ContextRoute = { readonly view: "context"; readonly kind: "browse"; readonly mode: ContextMode }
  | { readonly view: "context"; readonly kind: "invalid" };
export function parseContextRoute(hash: string): ContextRoute {
  const invalid = { view: "context", kind: "invalid" } as const;
  const [path, search = "", extra] = hash.replace(/^#/, "").split("?");
  const params = [...new URLSearchParams(search)];
  if (path !== "context" || extra !== undefined || (search && search.split("&").some(p => !p)) || params.length > 1 ||
      params.some(([k, v]) => k !== "mode" || !["sample", "live"].includes(v))) return invalid;
  return { view: "context", kind: "browse", mode: (params[0]?.[1] ?? "sample") as ContextMode };
}
export const contextHash = (mode: ContextMode = "sample") => `#context?mode=${mode}`;
