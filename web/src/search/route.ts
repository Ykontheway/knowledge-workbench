export type SearchMode = "sample" | "live";
export type SearchRoute = { readonly view: "search"; readonly kind: "browse"; readonly mode: SearchMode }
  | { readonly view: "search"; readonly kind: "invalid" };

export function parseSearchRoute(hash: string): SearchRoute {
  const invalid = { view: "search", kind: "invalid" } as const;
  const [path, search = "", extra] = hash.replace(/^#/, "").split("?");
  if (path !== "search" || extra !== undefined) return invalid;
  const params = [...new URLSearchParams(search)];
  if (params.length > 1 || params.some(([k, v]) => k !== "mode" || !["sample", "live"].includes(v))) return invalid;
  return { view: "search", kind: "browse", mode: (params[0]?.[1] ?? "sample") as SearchMode };
}

export const searchHash = (mode: SearchMode = "sample") => `#search?mode=${mode}`;
