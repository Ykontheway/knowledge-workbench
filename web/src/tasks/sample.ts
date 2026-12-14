import { validContent, validateTask, type TaskContent, type TaskItem } from "./contracts";
export const TASK_STORAGE_KEY = "knowledge-workbench.tasks.v1";
export const SAMPLE_LIBRARY = "d".repeat(64);
export function initialTasks(): TaskItem[] {
  return [
    { id: "01300000-0000-4000-8000-000000000001", title: "验证跨工具知识检索", body: "目标：让另一会话检索到本机保存的任务。\n\n验收：保存 Markdown，确认索引结果，再从知识检索页查询任务标题。", state: "doing" },
    { id: "01300000-0000-4000-8000-000000000002", title: "准备工作台体验反馈", body: "记录任务编辑、状态切换与重启恢复的体验。\n\n此处是浏览器样例，可自由编辑并重置。", state: "todo" },
  ].map(value => ({ ...value, state: value.state as TaskItem["state"], schemaVersion: 1, libraryId: SAMPLE_LIBRARY, revision: 1, indexStatus: "browser", decisions: [], handoff: { summary: "", todos: [] }, error: null, document: null, createdAt: "2026-12-14T00:00:00Z", updatedAt: "2026-12-14T00:00:00Z" }));
}
export function readBrowserTasks(): TaskItem[] {
  let text: string | null;
  try { text = localStorage.getItem(TASK_STORAGE_KEY); } catch { throw Error("task_browser_unavailable"); }
  if (text === null) return initialTasks();
  try {
    if (text.length > 1024 * 1024) throw Error();
    const data = JSON.parse(text) as unknown;
    if (!Array.isArray(data) || data.length > 100) throw Error();
    const tasks = data.map(v => validateTask(v, SAMPLE_LIBRARY, true, true));
    if (tasks.some(v => v.indexStatus !== "browser") || new Set(tasks.map(v => v.id)).size !== tasks.length) throw Error();
    return tasks;
  } catch { throw Error("task_browser_invalid"); }
}
export function saveBrowserTask(id: string, expected: number, content: TaskContent): TaskItem {
  if (!validContent(content)) throw Error("task_invalid");
  const tasks = readBrowserTasks(), previous = tasks.find(t => t.id === id);
  if ((previous?.revision ?? 0) !== expected) throw Error("task_http_409");
  const now = new Date().toISOString();
  const next: TaskItem = { ...content, id, schemaVersion: 1, libraryId: SAMPLE_LIBRARY, revision: expected + 1, indexStatus: "browser", error: null, document: null, createdAt: previous?.createdAt ?? now, updatedAt: now };
  validateTask(next, SAMPLE_LIBRARY, true, true);
  const values = [next, ...tasks.filter(t => t.id !== id)];
  const text = JSON.stringify(values);
  if (values.length > 100 || text.length > 1024 * 1024) throw Error("task_browser_unavailable");
  try { localStorage.setItem(TASK_STORAGE_KEY, text); } catch { throw Error("task_browser_unavailable"); }
  return next;
}
export function resetBrowserTasks(): TaskItem[] {
  try { localStorage.removeItem(TASK_STORAGE_KEY); } catch { throw Error("task_browser_unavailable"); }
  return initialTasks();
}
