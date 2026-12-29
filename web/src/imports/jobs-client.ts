import { workbenchFetch } from "../shared/workbenchFetch";
import { readBoundedBytes } from "../shared/readBoundedBytes";
import { validImportFilename, validateImportResult, type ImportCapability, type ImportResult } from "./contracts";
import { validateFile, sampleCapability, sampleResult } from "./client";

export type ImportPolicy = "version" | "skip";
export type JobStatus = "processing" | "completed" | "skipped" | "failed" | "unconfirmed";
export interface ImportJob { schemaVersion: 1; id: string; libraryId: string; filename: string; bytes: number; policy: ImportPolicy; status: JobStatus; attempts: number; error: string | null; retryable: boolean; result: ImportResult | null; createdAt: string; updatedAt: string }
export interface JobPage { schemaVersion: 1; libraryId: string; items: ImportJob[]; total: number }
const uuid = (value: unknown) => typeof value === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const date = (value: unknown) => typeof value === "string" && value.length < 65 && Number.isFinite(Date.parse(value));
export function validateJob(value: unknown, capability: ImportCapability): ImportJob {
  if (!object(value) || value.schemaVersion !== 1 || !uuid(value.id) || value.libraryId !== capability.library.id ||
      typeof value.filename !== "string" || !validImportFilename(value.filename) || !Number.isSafeInteger(value.bytes) || Number(value.bytes) < 1 || Number(value.bytes) > capability.maxBytes ||
      !["version", "skip"].includes(String(value.policy)) || !["processing", "completed", "skipped", "failed", "unconfirmed"].includes(String(value.status)) ||
      !Number.isSafeInteger(value.attempts) || Number(value.attempts) < 1 || typeof value.retryable !== "boolean" ||
      value.retryable !== (value.status === "failed" && ["import_busy", "import_storage_unavailable"].includes(String(value.error))) ||
      !(value.error === null || (typeof value.error === "string" && /^\w{1,80}$/.test(value.error))) ||
      !date(value.createdAt) || !date(value.updatedAt)) throw Error("import_invalid_response");
  if (["completed", "skipped"].includes(String(value.status))) {
    const result = validateImportResult(value.result, capability.library.id, value.filename, capability.library.mode);
    if (result.bytes !== value.bytes || value.error !== null || value.retryable) throw Error("import_invalid_response");
  } else if (value.result !== null) throw Error("import_invalid_response");
  return value as unknown as ImportJob;
}
async function json(response: Response) {
  if (!response.ok) { await response.body?.cancel(); throw Error(`import_http_${response.status}`); }
  if (!response.headers.get("content-type")?.startsWith("application/json")) throw Error("import_invalid_response");
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await readBoundedBytes(response, 64 * 1024))) as unknown;
}
function live(capability: ImportCapability, preview: boolean, write = false) {
  if (preview || capability.library.mode !== "live") throw Error("import_live_disabled");
  if (write && !capability.enabled) throw Error("import_disabled");
}
function headers(capability: ImportCapability) {
  return { "Content-Type": "application/octet-stream", "X-Knowledge-Intent": "single-file-import", "X-Knowledge-Library": capability.library.id };
}
export async function jobPage(capability: ImportCapability, preview: boolean, signal: AbortSignal): Promise<JobPage> {
  live(capability, preview);
  const data = await json(await workbenchFetch("/v1/workbench/imports/jobs", { signal, credentials: "omit", redirect: "error" }));
  if (!object(data) || data.schemaVersion !== 1 || data.libraryId !== capability.library.id || !Array.isArray(data.items) || data.items.length > 10 || !Number.isSafeInteger(data.total) || Number(data.total) < data.items.length) throw Error("import_invalid_response");
  return { schemaVersion: 1, libraryId: capability.library.id, total: Number(data.total), items: data.items.map(value => validateJob(value, capability)) };
}
export async function createJob(file: File, policy: ImportPolicy, id: string, capability: ImportCapability, preview: boolean, signal: AbortSignal) {
  live(capability, preview, true); validateFile(file);
  if (!uuid(id) || !["version", "skip"].includes(policy)) throw Error("import_file_invalid");
  const data = await json(await workbenchFetch(`/v1/workbench/imports/jobs?${new URLSearchParams({ filename: file.name.normalize("NFC"), policy })}`, {
    method: "POST", body: file, signal, credentials: "omit", redirect: "error", headers: { ...headers(capability), "X-Knowledge-Request": id },
  }));
  const result = validateJob(data, capability);
  if (result.id !== id || result.filename !== file.name.normalize("NFC") || result.bytes !== file.size || result.policy !== policy) throw Error("import_invalid_response");
  return result;
}
export async function readJob(id: string, capability: ImportCapability, preview: boolean, signal: AbortSignal) {
  live(capability, preview);
  if (!uuid(id)) throw Error("import_file_invalid");
  const result = validateJob(await json(await workbenchFetch(`/v1/workbench/imports/jobs/${id}`, { signal, credentials: "omit", redirect: "error" })), capability);
  if (result.id !== id) throw Error("import_invalid_response");
  return result;
}
export async function retryJob(job: ImportJob, capability: ImportCapability, preview: boolean, signal: AbortSignal) {
  live(capability, preview, true);
  if (!job.retryable || !uuid(job.id) || job.libraryId !== capability.library.id) throw Error("import_retry_unsafe");
  const result = validateJob(await json(await workbenchFetch(`/v1/workbench/imports/jobs/${job.id}/retry?attempt=${job.attempts}`, {
    method: "POST", signal, credentials: "omit", redirect: "error", headers: headers(capability),
  })), capability);
  if (result.id !== job.id) throw Error("import_invalid_response");
  return result;
}
export function sampleFailedJob(): ImportJob {
  return { schemaVersion: 1, id: "d5555555-5555-4555-8555-555555555555", libraryId: sampleCapability().library.id,
    filename: "deployment-guide.md", bytes: sampleResult("deployment-guide.md").bytes, policy: "version", status: "failed", attempts: 1,
    error: "import_busy", retryable: true, result: null, createdAt: "2026-12-03T00:00:00Z", updatedAt: "2026-12-03T00:00:00Z" };
}
export const jobLabel: Record<JobStatus, string> = { processing: "服务处理中", completed: "成功", skipped: "同名已跳过", failed: "失败", unconfirmed: "结果待核对" };
export function jobReason(job: ImportJob) {
  if (job.status === "unconfirmed") return "处理曾中断或结果尚未确认。请先核对资料库，此任务禁止再次写入。";
  if (job.error === "import_busy") return "资料库正在导入其他文件；稍后可单独重试此项。";
  if (job.error === "import_storage_unavailable") return "原文保存位置不可用；修复后可重试此项。";
  if (job.error === "import_encoding_invalid" || job.error === "import_content_empty_or_binary") return "内容应为非空 UTF-8 文本。请修正后重新选择文件。";
  return job.error ? "文件未能导入；请核对资料库与运行状态。" : "";
}
