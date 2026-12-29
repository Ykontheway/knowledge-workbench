import { snapshot } from "../data";
import type { LibraryPageData, LibrarySource, LibraryDocument } from "./types";
import type { LibraryBrowseRoute } from "./route";

const capturedAt = (() => {
  if (typeof snapshot.as_of !== "string") throw new Error("sample_snapshot_time_missing");
  return snapshot.as_of;
})();
const sources: LibrarySource[] = snapshot.sources.map(source => ({
  id: source.id, kind: source.kind, title: source.title ?? "未命名来源", uri: source.uri,
  createdAt: source.documents[0]?.ingested_at ?? capturedAt, versionCount: source.documents.length,
}));
const documents: LibraryDocument[] = snapshot.sources.flatMap(source => source.documents.map(document => ({
  id: document.id, sourceId: source.id, sourceTitle: source.title ?? "未命名来源", locator: source.uri,
  contentType: document.content_type, checksum: document.checksum, ingestedAt: document.ingested_at, unitCount: document.units.length,
}))).sort((a, b) => b.ingestedAt.localeCompare(a.ingestedAt) || a.id.localeCompare(b.id));

export function sampleLibraryPage(route: LibraryBrowseRoute): LibraryPageData {
  if (route.sourceId && !sources.some(source => source.id === route.sourceId)) throw new Error("library_source_not_found");
  const items = route.resource === "sources" ? sources : documents.filter(document => !route.sourceId || document.sourceId === route.sourceId);
  return { schemaVersion: 1, resource: route.resource, library: {
    id: "knowledge-public-snapshot-v1", mode: "sample", label: "Knowledge 公开样例",
    databasePath: null, sourceCount: sources.length, documentCount: documents.length, capturedAt,
  }, items: items.slice(route.offset, route.offset + route.limit), total: items.length,
  limit: route.limit, offset: route.offset, sourceId: route.sourceId ?? null };
}

export function sampleDocumentContent(id: string): string | null {
  for (const source of snapshot.sources) {
    const document = source.documents.find(document => document.id === id);
    if (document) return document.content;
  }
  return null;
}
