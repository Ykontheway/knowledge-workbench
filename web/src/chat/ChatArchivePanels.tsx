import { TextExport } from "../shared/TextExport";
import { chatMarkdown, type ChatSession, type ChatRequest } from "./contracts";
export function ChatAttempts({
  currentRequest,
}: {
  currentRequest?: ChatRequest;
}) {
  return (
    <>
      {currentRequest && (
        <details
          open
          className="rounded-2xl border border-stone-200 bg-white p-5"
        >
          <summary className="font-semibold text-primary">
            本轮路由与尝试 · {currentRequest.status}
          </summary>
          <p className="mt-3 text-sm">{currentRequest.reason}</p>
          {currentRequest.error && (
            <p className="mt-2 text-sm text-red-800">{currentRequest.error}</p>
          )}
          <ol className="mt-3 space-y-2">
            {currentRequest.attempts.map((a, i) => (
              <li key={i} className="rounded-xl bg-stone-50 p-3 text-sm">
                <strong>
                  {i + 1}. {a.modelId}
                </strong>{" "}
                · {a.status} · {a.durationMs} ms · 输入 {a.inputChars} 字符
                {a.error && (
                  <span className="ml-2 text-red-800">{a.error}</span>
                )}
                {a.finishReason && (
                  <span className="ml-2">结束：{a.finishReason}</span>
                )}
                {a.usage && (
                  <span className="mt-1 block text-xs">
                    用量：{JSON.stringify(a.usage)}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </details>
      )}
    </>
  );
}
export function ChatExport({
  session,
  busy,
}: {
  session: ChatSession;
  busy: boolean;
}) {
  return (
    <details className="rounded-2xl border border-stone-200 bg-white p-5">
      <summary className="font-semibold text-primary">导出与交接</summary>
      <div className="mt-4 space-y-4">
        <TextExport
          content={JSON.stringify(session, null, 2)}
          filename={`knowledge-chat-${session.id}.json`}
          label="Knowledge JSON"
          disabled={busy}
        />
        <TextExport
          content={chatMarkdown(session)}
          filename={`knowledge-chat-${session.id}.md`}
          label="聊天 Markdown"
          disabled={busy}
        />
        <p className="text-xs leading-6 text-stone-500">
          JSON 保存全部分支、模型来源、请求尝试与原始记录；Markdown
          保存全部消息用于阅读。导出的个人内容请按实际需要分享。
        </p>
      </div>
    </details>
  );
}
