import type { TaskContent, TaskItem } from "./contracts";
const validId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
export type Decision = { id: string; text: string; status: "candidate" | "confirmed" };
export type Handoff = { summary: string; todos: string[] };
export const emptyHandoff = (): Handoff => ({ summary: "", todos: [] });
const text = (v: unknown, max: number, nonempty = false): v is string => typeof v === "string" && v.length <= max && (!nonempty || !!v.trim()) && !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v);
export function validExtras(value: TaskContent) {
  const decisions = value.decisions ?? [], handoff = value.handoff ?? emptyHandoff();
  return Array.isArray(decisions) && decisions.length <= 20 && decisions.every(d => d && validId(d.id) && text(d.text, 1000, true) && ["candidate", "confirmed"].includes(d.status)) && new Set(decisions.map(d => d.id)).size === decisions.length && handoff && text(handoff.summary, 2000) && Array.isArray(handoff.todos) && handoff.todos.length <= 20 && handoff.todos.every(t => text(t, 300, true));
}
export function contentOf(item?: TaskItem): TaskContent {
  return { title: item?.title ?? "", body: item?.body ?? "", state: item?.state ?? "todo", decisions: item?.decisions ?? [], handoff: item?.handoff ?? emptyHandoff() };
}
function block(value: string) { const length = Math.max(3, 1 + Math.max(0, ...Array.from(value.matchAll(/`+/g), m => m[0].length))); const fence = "`".repeat(length); return `${fence}text\n${value}\n${fence}\n`; }
export function handoffMarkdown(item: TaskItem): string {
  const extra = contentOf(item), doc = item.document;
  let result = `# Knowledge 任务交接\n\n任务 ID：${item.id}\n任务版本：${item.revision}\n资料库 ID：${item.libraryId}\n更新时间：${item.updatedAt}\n${doc ? `文档 ID：${doc.id}\n文档 SHA-256：${doc.checksum}\n来源 ID：${doc.sourceId}` : "索引尚未确认；暂无可核对的文档版本。"}\n\n# Knowledge 任务\n\n任务 ID：${item.id}\n标题：${JSON.stringify(item.title)}\n状态：${item.state}\n\n## 工作内容\n\n${block(item.body)}`;
  for (const [status, name] of [["confirmed", "已确认决策"], ["candidate", "候选决策（尚未确认）"]]) {
    const entries = extra.decisions!.filter(d => d.status === status);
    result += `\n## ${name}\n\n${entries.map(d => `决策 ID：${d.id}\n\n${block(d.text)}\n`).join("") || "无\n"}`;
  }
  return result + `\n## 交接摘要\n\n${block(extra.handoff!.summary)}\n## 待办\n\n${extra.handoff!.todos.map(block).join("")}`;
}
