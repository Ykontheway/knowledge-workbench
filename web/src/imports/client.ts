import { workbenchFetch } from "../shared/workbenchFetch";
import { checkConnection } from "../entry/connection-client";
import { readBoundedBytes } from "../shared/readBoundedBytes";
import { snapshot } from "../data";
import { sampleLibraryPage } from "../library/sample";
import { MAX_IMPORT_BYTES, IMPORT_EXTENSIONS, validImportFilename, validateCapability, validateImportResult, type ImportResult, type ImportCapability } from "./contracts";

export async function importCapability(preview: boolean, signal: AbortSignal): Promise<ImportCapability> {
  if (preview) throw Error("import_live_disabled");
  const status = await checkConnection(signal);
  if (status.state !== "ready") throw Error(`import_connection_${status.state}`);
  const response = await workbenchFetch("/v1/workbench/imports/capabilities", { credentials: "omit", redirect: "error", signal });
  return validateCapability(await readJSON(response), "live");
}
async function readJSON(response: Response): Promise<unknown> {
  if (!response.ok) { await response.body?.cancel(); throw Error(`import_http_${response.status}`); }
  if (!response.headers.get("content-type")?.startsWith("application/json")) throw Error("import_invalid_response");
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await readBoundedBytes(response, 16 * 1024)));
}
export function validateFile(file: Pick<File, "name" | "size">) {
  if (!validImportFilename(file.name)) throw Error("import_file_invalid");
  if (file.size < 1 || file.size > MAX_IMPORT_BYTES) throw Error("import_size_invalid");
}
export async function uploadFile(file: File, capability: ImportCapability, preview: boolean, signal: AbortSignal): Promise<ImportResult> {
  if (preview || capability.library.mode !== "live") throw Error("import_live_disabled");
  if (!capability.enabled) throw Error("import_disabled");
  validateFile(file);
  const response = await workbenchFetch(`/v1/workbench/imports?${new URLSearchParams({ filename: file.name.normalize("NFC") })}`, {
    method: "POST", body: file, signal, credentials: "omit", redirect: "error",
    headers: { "Content-Type": "application/octet-stream", "X-Knowledge-Intent": "single-file-import", "X-Knowledge-Library": capability.library.id },
  });
  const result = validateImportResult(await readJSON(response), capability.library.id, file.name, "live");
  if (result.bytes !== file.size) throw Error("import_invalid_response");
  return result;
}
export function sampleCapability(): ImportCapability {
  const data = sampleLibraryPage({ view: "library", kind: "browse", mode: "sample", resource: "sources", limit: 20, offset: 0 });
  return { schemaVersion: 1, enabled: false, extensions: IMPORT_EXTENSIONS, maxBytes: MAX_IMPORT_BYTES, library: data.library };
}
export const sampleFilenames = snapshot.sources.map(source => source.title ?? "");
export function sampleResult(filename: string): ImportResult {
  const source = snapshot.sources.find(source => source.title === filename);
  const document = [...(source?.documents ?? [])].sort((a, b) => b.ingested_at.localeCompare(a.ingested_at))[0];
  if (!source || !document || typeof document.content !== "string") throw Error("import_sample_missing");
  return { schemaVersion: 1, status: "completed", filename, bytes: new TextEncoder().encode(document.content).length,
    library: sampleCapability().library, document: { id: document.id, sourceId: source.id, checksum: document.checksum,
      contentType: document.content_type, unitCount: document.units.length, created: false, reverted: false } };
}
export function importError(error: unknown): string {
  const code = error instanceof Error ? error.message : "";
  if (code === "import_file_invalid") return "请选择文件名有效的 Markdown 或 TXT 文件，支持中文和空格。";
  if (code === "import_size_invalid" || code === "import_http_413") return "文件应非空且不超过 1 MiB。";
  if (code === "import_connection_unconfigured") return "尚未配置本机服务，请按 README 启动工作台。";
  if (code === "import_disabled" || code === "import_http_403") return "此服务尚未开启文件导入，请按 README 开启后重新检查。";
  if (code === "import_connection_unauthorized" || code === "import_http_401") return "导入未获授权，请检查服务启动配置。";
  if (code === "import_http_404") return "服务缺少文件导入接口，请使用 D5 工作台运行时。";
  if (code === "import_http_400" || code === "import_http_415") return "文件名或上传格式无效，请重新选择 Markdown/TXT 文件。";
  if (code === "import_http_422") return "文件应为有效 UTF-8 文本，并包含非空文字；暂不支持二进制文件。";
  if (code === "import_http_409") return "资料库已变化或正在导入，请核对资料库并重新检查。";
  if (code.startsWith("import_connection_")) return "本机服务未就绪，请先检查连接。";
  return "导入结果尚未确认，请先查看资料库核对，避免立即重复提交。";
}
