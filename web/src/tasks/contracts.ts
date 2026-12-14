import { validExtras, type Decision, type Handoff } from "./handoff";
export type TaskState = "todo" | "doing" | "done";
export type TaskContent = { title: string; body: string; state: TaskState; decisions?: Decision[]; handoff?: Handoff };
export type TaskDocument = { id: string; sourceId: string; checksum: string; unitCount: number };
export type TaskItem = TaskContent & { schemaVersion: 1; id: string; libraryId: string; revision: number; indexStatus: "browser" | "indexed" | "pending" | "failed" | "unconfirmed"; error: string | null; document: TaskDocument | null; createdAt: string; updatedAt: string };
export type TaskSummary = Omit<TaskItem, "body">;
export type TaskCapability = { schemaVersion: 1; enabled: boolean; libraryId: string };
export type TaskPage = { schemaVersion: 1; libraryId: string; items: TaskSummary[]; total: number; offset: number };
export const validId = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
export const validLibrary = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
export function validContent(value: unknown): value is TaskContent {
  if (!value || typeof value !== "object") return false;
  const v = value as TaskContent;
  return validExtras(v) && typeof v.title === "string" && !!v.title.trim() && v.title.length <= 160 && !/[\x00-\x1f\x7f]/.test(v.title) &&
    typeof v.body === "string" && v.body.length <= 16000 && !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v.body) && ["todo", "doing", "done"].includes(v.state) && new TextEncoder().encode(JSON.stringify(v)).length <= 65536;
}
export function validateTask(raw: unknown, library: string, detail = true, sample = false): TaskItem {
  if (!raw || typeof raw !== "object") throw Error("task_response_invalid");
  const v = raw as TaskItem;
  if (v.schemaVersion !== 1 || !validId(v.id) || v.libraryId !== library || !Number.isSafeInteger(v.revision) || v.revision < 1 || v.revision > 1000001 ||
      !validContent({ title: v.title, body: detail ? v.body : "", state: v.state, decisions: detail ? v.decisions : [], handoff: detail ? v.handoff : undefined }) || !["indexed", "pending", "failed", "unconfirmed", ...(sample ? ["browser"] : [])].includes(v.indexStatus) ||
      !(v.error === null || (typeof v.error === "string" && /^[a-z_]{1,80}$/.test(v.error))) || ![v.createdAt, v.updatedAt].every(d => typeof d === "string" && d.length <= 40 && Number.isFinite(Date.parse(d)))) throw Error("task_response_invalid");
  if (v.document !== null && (!v.document || !validId(v.document.id) || !validId(v.document.sourceId) || !validLibrary(v.document.checksum) || !Number.isSafeInteger(v.document.unitCount) || v.document.unitCount < 0)) throw Error("task_response_invalid");
  if ((v.indexStatus === "indexed") !== (v.document !== null) || (v.indexStatus === "browser" && v.error !== null)) throw Error("task_response_invalid");
  return v;
}
