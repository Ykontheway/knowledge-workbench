import type { LibraryMode, LibraryResource } from "./types";

export interface LibraryBrowseRoute {
  readonly view: "library";
  readonly kind: "browse";
  readonly mode: LibraryMode;
  readonly resource: LibraryResource;
  readonly sourceId?: string;
  readonly limit: number;
  readonly offset: number;
}
export interface LibraryInvalidRoute { readonly view: "library"; readonly kind: "invalid" }
export type LibraryRoute = LibraryBrowseRoute | LibraryInvalidRoute;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseLibraryRoute(hash: string): LibraryRoute {
  const invalid = { view: "library", kind: "invalid" } as const;
  const [path, search = "", extra] = hash.replace(/^#/, "").split("?");
  if (path !== "library" || extra !== undefined) return invalid;
  const params = new URLSearchParams(search);
  const keys = [...params.keys()];
  if (keys.length !== new Set(keys).size || keys.some(key => !["mode", "tab", "source", "limit", "offset"].includes(key))) return invalid;
  const mode = params.get("mode") ?? "sample", resource = params.get("tab") ?? "sources";
  const sourceId = params.get("source")?.toLowerCase();
  const limit = params.get("limit") ?? "20", offset = params.get("offset") ?? "0";
  if (!["sample", "live"].includes(mode) || !["sources", "documents"].includes(resource) ||
      (sourceId !== undefined && (!uuid.test(sourceId) || resource !== "documents")) ||
      !/^[1-9]\d*$/.test(limit) || Number(limit) > 100 || !/^(0|[1-9]\d*)$/.test(offset) || Number(offset) > 100_000) return invalid;
  return { view: "library", kind: "browse", mode: mode as LibraryMode, resource: resource as LibraryResource, sourceId, limit: Number(limit), offset: Number(offset) };
}

export function libraryHash(options: Partial<Omit<LibraryBrowseRoute, "view" | "kind">> = {}): string {
  const params = new URLSearchParams({ mode: options.mode ?? "sample" });
  if (options.resource === "documents") params.set("tab", "documents");
  if (options.sourceId) params.set("source", options.sourceId);
  if (options.limit !== undefined && options.limit !== 20) params.set("limit", String(options.limit));
  if (options.offset) params.set("offset", String(options.offset));
  const hash = `#library?${params}`;
  if (parseLibraryRoute(hash).kind === "invalid") throw new Error("invalid_library_route");
  return hash;
}
