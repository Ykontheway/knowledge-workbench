import { workbenchFetch } from "../shared/workbenchFetch";
import { checkConnection } from "../entry/connection-client";
import { readBoundedBytes } from "../shared/readBoundedBytes";
import { validContent, validId, validLibrary, validateTask, type TaskContent, type TaskItem, type TaskCapability, type TaskPage } from "./contracts";
const prefix = "/v1/workbench/tasks";
async function json(response: Response): Promise<unknown> {
  if (!response.ok) { await response.body?.cancel(); throw Error(`task_http_${response.status}`); }
  if (!response.headers.get("content-type")?.startsWith("application/json")) throw Error("task_response_invalid");
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await readBoundedBytes(response, 256 * 1024)));
}
export async function taskCapability(preview: boolean, signal: AbortSignal): Promise<TaskCapability> {
  if (preview) throw Error("task_live_disabled");
  const connection = await checkConnection(signal);
  if (connection.state !== "ready") throw Error(`task_connection_${connection.state}`);
  const value = await json(await workbenchFetch(`${prefix}/capabilities`, { signal, credentials: "omit", redirect: "error" })) as TaskCapability;
  if (!value || value.schemaVersion !== 1 || typeof value.enabled !== "boolean" || !validLibrary(value.libraryId)) throw Error("task_response_invalid");
  return value;
}
export async function taskRequest(action: "list" | "get" | "save" | "index", capability: TaskCapability, preview: boolean, signal: AbortSignal, id = "", revision = 0, content?: TaskContent, offset = 0): Promise<TaskItem | TaskPage> {
  if (preview || !validLibrary(capability.libraryId)) throw Error("task_live_disabled");
  const post = action === "save" || action === "index";
  if (post && !capability.enabled) throw Error("task_disabled");
  if ((action !== "list" && !validId(id)) || !Number.isSafeInteger(revision) || revision < 0 || revision > 1000000 || !Number.isSafeInteger(offset) || offset < 0 || offset > 100000) throw Error("task_invalid");
  if (action === "save" && !validContent(content)) throw Error("task_invalid");
  const path = action === "list" ? `${prefix}?offset=${offset}` : `${prefix}/${id}${action === "index" ? "/index" : ""}${post ? `?revision=${revision}` : ""}`;
  const value = await json(await workbenchFetch(path, { method: post ? "POST" : "GET", signal, credentials: "omit", redirect: "error",
    headers: post ? { "Content-Type": "application/json", "X-Knowledge-Intent": "task-save", "X-Knowledge-Library": capability.libraryId } : undefined,
    body: action === "save" ? JSON.stringify(content) : undefined }));
  if (action !== "list") {
    const item = validateTask(value, capability.libraryId);
    if (item.id !== id || (action === "save" && (item.revision !== revision + 1 || item.title !== content?.title || item.body !== content?.body || item.state !== content?.state || JSON.stringify(item.decisions ?? []) !== JSON.stringify(content?.decisions ?? []) || JSON.stringify(item.handoff ?? { summary: "", todos: [] }) !== JSON.stringify(content?.handoff ?? { summary: "", todos: [] }))) || (action === "index" && item.revision !== revision)) throw Error("task_response_invalid");
    return item;
  }
  const page = value as TaskPage;
  if (!page || page.schemaVersion !== 1 || page.libraryId !== capability.libraryId || !Array.isArray(page.items) || page.items.length > 20 || !Number.isSafeInteger(page.total) || page.total < 0 || page.offset !== offset || page.items.length > page.total) throw Error("task_response_invalid");
  page.items.forEach(item => validateTask(item, capability.libraryId, false));
  if (new Set(page.items.map(i => i.id)).size !== page.items.length) throw Error("task_response_invalid");
  return page;
}
export function taskError(error: unknown): string {
  const code = error instanceof Error ? error.message : "";
  if (code === "task_http_409") return "任务已被另一会话修改、资料库已变化或服务正在处理。请重新读取当前任务后再编辑。";
  if (code === "task_disabled" || code === "task_http_403") return "服务未启用任务写入，请使用 --enable-import 启动后重新检查。";
  if (code === "task_http_401") return "任务接口未获授权，请检查本机启动配置。";
  if (code === "task_http_404") return "任务不存在或运行时缺少 D13 接口，请重新读取并检查运行时版本。";
  if (code === "task_browser_unavailable") return "浏览器存储不可用，编辑内容尚未保存；请保留正文后重试。";
  if (code === "task_browser_invalid") return "浏览器任务记录无法读取；可重置为公开样例，当前记录会被清除。";
  if (code === "task_invalid" || code === "task_http_400" || code === "task_http_413") return "请填写标题（最多 160 字）和有效正文（最多 16000 字、请求 64 KiB），任务状态须有效。";
  if (code.startsWith("task_connection_")) return "本机服务未就绪，请检查连接和启动配置。";
  return "本次结果尚未确认，编辑内容已保留；请重新读取当前任务核对保存状态。";
}
