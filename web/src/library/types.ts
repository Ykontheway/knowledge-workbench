export type LibraryMode = "sample" | "live";
export type LibraryResource = "sources" | "documents";
export interface LibraryIdentity {
  readonly id: string;
  readonly mode: LibraryMode;
  readonly label: string;
  readonly databasePath: string | null;
  readonly sourceCount: number;
  readonly documentCount: number;
  readonly capturedAt: string;
}
export interface LibrarySource {
  readonly id: string;
  readonly kind: string;
  readonly title: string;
  readonly uri: string;
  readonly createdAt: string;
  readonly versionCount: number;
}
export interface LibraryDocument {
  readonly id: string;
  readonly sourceId: string;
  readonly sourceTitle: string;
  readonly locator: string;
  readonly contentType: string;
  readonly checksum: string;
  readonly ingestedAt: string;
  readonly unitCount: number;
}
export interface LibraryPageData {
  readonly schemaVersion: 1;
  readonly resource: LibraryResource;
  readonly library: LibraryIdentity;
  readonly items: readonly (LibrarySource | LibraryDocument)[];
  readonly total: number;
  readonly limit: number;
  readonly offset: number;
  readonly sourceId: string | null;
}
export const isSource = (item: LibrarySource | LibraryDocument): item is LibrarySource => "uri" in item;
