export interface ModelProfile {
  id: string;
  label: string;
  provider: "openai" | "anthropic" | "gemini";
  baseUrl: string;
  model: string;
  keyEnv: string;
  categories: string[];
  maxInputChars: number;
  maxOutputTokens: number;
  enabled: boolean;
  credentialsReady?: boolean;
}
export interface ChatMessage {
  id: string;
  parentId: string | null;
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  blocks: unknown[];
  createdAt: string;
  metadata: Record<string, unknown>;
}
export interface ChatAttempt {
  modelId: string;
  provider: string;
  model: string;
  status: string;
  error: string | null;
  durationMs: number;
  inputChars: number;
  usage?: Record<string, number>;
  finishReason?: string;
}
export interface ChatRequest {
  id: string;
  status: "pending" | "completed" | "failed" | "interrupted";
  error: string | null;
  mode: string;
  category: string;
  reason: string;
  userMessageId: string;
  attempts: ChatAttempt[];
}
export interface ChatSession {
  schemaVersion: 1;
  format: "knowledge-chat";
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
  activeLeafId: string | null;
  requests: ChatRequest[];
  source: Record<string, unknown>;
  warnings: string[];
  revision: number;
  libraryId: string;
}
export interface ChatCapability {
  schemaVersion: 1;
  libraryId: string;
  enabled: boolean;
  models: ModelProfile[];
}
export type ChatSummary = Pick<
  ChatSession,
  "id" | "title" | "revision" | "updatedAt" | "activeLeafId"
>;
export interface ChatList {
  items: ChatSummary[];
  total: number;
  offset: number;
}
export interface SendChat {
  id: string;
  revision: number;
  parentId: string | null;
  text: string;
  mode: "manual" | "auto";
  modelId: string;
  category: string;
  fallback: boolean;
  allowTextOnly: boolean;
}
export const MAX_CHAT_BYTES = 4 * 1024 * 1024;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export function validateSession(raw: unknown): ChatSession {
  if (!raw || typeof raw !== "object") throw Error("chat_response_invalid");
  const s = raw as ChatSession;
  if (
    s.schemaVersion !== 1 ||
    s.format !== "knowledge-chat" ||
    !uuid.test(s.id) ||
    typeof s.title !== "string" ||
    s.title.length > 160 ||
    !Array.isArray(s.messages) ||
    s.messages.length > 2000 ||
    !Array.isArray(s.requests) ||
    !Array.isArray(s.warnings) ||
    !s.source ||
    typeof s.source !== "object"
  )
    throw Error("chat_response_invalid");
  const ids = new Set<string>();
  for (const m of s.messages) {
    if (
      !m ||
      !uuid.test(m.id) ||
      ids.has(m.id) ||
      !["system", "user", "assistant", "tool"].includes(m.role) ||
      typeof m.content !== "string" ||
      !Array.isArray(m.blocks) ||
      !m.metadata ||
      typeof m.metadata !== "object"
    )
      throw Error("chat_response_invalid");
    ids.add(m.id);
  }
  const parents = new Map(s.messages.map((m) => [m.id, m.parentId]));
  for (const m of s.messages) {
    const seen = new Set<string>();
    let p: string | null = m.id;
    while (p !== null) {
      if (!ids.has(p) || seen.has(p)) throw Error("chat_tree_invalid");
      seen.add(p);
      p = parents.get(p) ?? null;
    }
  }
  if (s.activeLeafId !== null && !ids.has(s.activeLeafId))
    throw Error("chat_tree_invalid");
  for (const r of s.requests)
    if (
      !r ||
      !uuid.test(r.id) ||
      !["pending", "completed", "failed", "interrupted"].includes(r.status) ||
      !Array.isArray(r.attempts)
    )
      throw Error("chat_response_invalid");
  if (s.warnings.some((w) => typeof w !== "string"))
    throw Error("chat_response_invalid");
  return s;
}
export function activeMessages(session: ChatSession): ChatMessage[] {
  const byId = new Map(session.messages.map((m) => [m.id, m]));
  const result: ChatMessage[] = [];
  let id = session.activeLeafId;
  while (id) {
    const m = byId.get(id);
    if (!m || result.length >= 2000) throw Error("chat_tree_invalid");
    result.push(m);
    id = m.parentId;
  }
  return result.reverse();
}
export function chatMarkdown(session: ChatSession): string {
  return [
    `# ${session.title}`,
    `会话：${session.id}`,
    "> Markdown 用于阅读与交接；完整消息树、原始字段和路由记录请保存 Knowledge JSON。",
    ...session.messages.flatMap((m) => [
      `## ${m.role}`,
      `消息：${m.id} · 父消息：${m.parentId ?? "无"}`,
      m.content,
    ]),
  ].join("\n\n");
}
