export interface DesktopStatus { schemaVersion: 1; state: "stopped" | "starting" | "ready" | "stopping" | "failed"; error: string | null; importEnabled: boolean; independentMcp: boolean; installationError?: string; maintenanceError?: string | null; maintenanceBusy?: boolean }
export interface BackupReport { schemaVersion: 1; coreVersion: string; createdAt: string; counts: Record<string, number>; status?: string }
export interface BackupSelection { canceled: boolean; token?: string; report?: BackupReport }
export interface VersionInfo { schemaVersion: 1; version: string; coreVersion: string; platform: string; architecture: string; packaged: boolean; dataFormat: number; startupError: string | null; upgradeBackup: boolean; runtime: { status: string; frozen: boolean; checks: Record<string, string> } | null }
export interface NativeFile { token: string; name: string; size: number }
export interface Selection { canceled: boolean; files: NativeFile[]; skipped: number }
export interface DesktopApi {
  request(value: { path: string; method: string; headers: Record<string, string>; body?: Uint8Array; id: string }): Promise<{ status: number; headers: Record<string, string>; body: Uint8Array }>;
  cancel(id: string): void;
  status(): Promise<DesktopStatus>;
  version(): Promise<VersionInfo>;
  backup(): Promise<BackupSelection>;
  inspectBackup(): Promise<BackupSelection>;
  restoreBackup(token: string): Promise<BackupReport>;
  diagnostics(): Promise<{ canceled: boolean }>;
  service(action: "start" | "stop" | "retry", enableImport: boolean): Promise<DesktopStatus>;
  select(kind: "files" | "directory" | "recent", recentToken?: string): Promise<Selection>;
  recent(): Promise<{ token: string; name: string }[]>;
  readFile(token: string): Promise<Uint8Array>;
  copyText(text: string): Promise<void>;
  drop(files: File[]): Promise<Selection>;
}
declare global { interface Window { knowledgeDesktop?: DesktopApi } }
export function desktopApi() { return typeof window === "undefined" ? undefined : window.knowledgeDesktop; }
