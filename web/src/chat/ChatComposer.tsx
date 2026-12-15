import {
  activeMessages,
  type ChatCapability,
  type ChatSession,
  type SendChat,
} from "./contracts";
import { chatButton, chatInput } from "./ModelSettings";
interface Props {
  session: ChatSession;
  capability?: ChatCapability;
  busy: boolean;
  writable: boolean;
  sample: boolean;
  draft: string;
  setDraft: (value: string) => void;
  mode: SendChat["mode"];
  setMode: (value: SendChat["mode"]) => void;
  modelId: string;
  setModelId: (value: string) => void;
  category: string;
  setCategory: (value: string) => void;
  fallback: boolean;
  setFallback: (value: boolean) => void;
  allowTextOnly: boolean;
  setAllowTextOnly: (value: boolean) => void;
  pending?: SendChat;
  onSend: () => void;
  onRetry: () => void;
}
export function ChatComposer({
  session,
  capability,
  busy,
  writable,
  sample,
  draft,
  setDraft,
  mode,
  setMode,
  modelId,
  setModelId,
  category,
  setCategory,
  fallback,
  setFallback,
  allowTextOnly,
  setAllowTextOnly,
  pending,
  onSend,
  onRetry,
}: Props) {
  const messages = activeMessages(session);
  return (
    <form
      className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5"
      onSubmit={(e) => {
        e.preventDefault();
        onSend();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm">
          选择方式
          <select
            className={chatInput}
            value={mode}
            onChange={(e) => setMode(e.target.value as SendChat["mode"])}
            disabled={busy}
          >
            <option value="manual">手动切换</option>
            <option value="auto">自动路由</option>
          </select>
        </label>
        <label className="text-sm">
          本轮模型
          <select
            className={chatInput}
            value={modelId}
            onChange={(e) => setModelId(e.target.value)}
            disabled={busy || mode === "auto"}
          >
            <option value="">请选择模型</option>
            {capability?.models
              .filter((p) => p.enabled)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label} · {p.model}
                </option>
              ))}
          </select>
        </label>
        <label className="text-sm">
          任务类别
          <select
            className={chatInput}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            disabled={busy}
          >
            <option value="auto">根据本轮消息判断</option>
            <option value="general">通用</option>
            <option value="code">编程</option>
            <option value="reasoning">推理</option>
            <option value="translation">翻译</option>
          </select>
        </label>
      </div>
      <div className="space-y-2 text-sm">
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            checked={fallback}
            disabled={busy}
            onChange={(e) => setFallback(e.target.checked)}
          />
          允许失败回退到其他已启用模型（本轮最多尝试 3
          个模型，消息会发给被尝试的服务）
        </label>
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            checked={allowTextOnly}
            disabled={busy}
            onChange={(e) => setAllowTextOnly(e.target.checked)}
          />
          历史包含附件或工具记录时，确认仅使用文本继续；原始记录仍保留
        </label>
      </div>
      <label className="block text-sm">
        本轮消息
        <textarea
          className={`${chatInput} mt-2 min-h-32`}
          maxLength={16000}
          value={draft}
          disabled={busy}
          placeholder="输入消息，或粘贴已核对的知识上下文…"
          onChange={(e) => setDraft(e.target.value)}
        />
      </label>
      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          className={chatButton}
          disabled={
            !writable ||
            sample ||
            !draft.trim() ||
            !capability?.models.some((m) => m.enabled)
          }
        >
          {busy ? "处理中…" : "发送并保存"}
        </button>
        {pending && (
          <button
            type="button"
            className={chatButton}
            disabled={!writable || sample}
            onClick={() => onSend()}
          >
            重发同一请求
          </button>
        )}
        {messages.at(-1)?.role === "user" && (
          <button
            type="button"
            className={chatButton}
            disabled={!writable || sample || !!pending}
            onClick={() => onRetry()}
          >
            用当前模型重试末条消息
          </button>
        )}
      </div>
      <p className="text-xs leading-6 text-stone-500">
        自动路由按任务类别与配置顺序选择，输入超过字符预算会尝试其他候选；历史不会静默截断。当前按完整文本返回回复，发送期间请等待保存结果。
      </p>
    </form>
  );
}
