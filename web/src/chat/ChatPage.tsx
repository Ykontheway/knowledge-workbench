import { useEffect, useMemo, useRef, useState } from "react";
import { MessageSquare, RefreshCw } from "lucide-react";
import { ChatComposer } from "./ChatComposer";
import { ChatAttempts, ChatExport } from "./ChatArchivePanels";
import {
  activeMessages,
  MAX_CHAT_BYTES,
  type ChatCapability,
  type ChatList,
  type ChatSession,
  type SendChat,
} from "./contracts";
import { ChatClient } from "./client";
import { ModelSettings, chatButton, chatInput } from "./ModelSettings";
import type { ChatRoute } from "./route";

export function ChatPage({
  route,
  preview,
}: {
  route: ChatRoute;
  preview: boolean;
}) {
  const sample = route.mode === "sample",
    invalid = route.kind === "invalid" || (preview && !sample);
  const client = useMemo(() => new ChatClient(sample), [sample]);
  const [capability, setCapability] = useState<ChatCapability>(),
    [list, setList] = useState<ChatList>({ items: [], total: 0, offset: 0 });
  const [session, setSession] = useState<ChatSession>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [title, setTitle] = useState(""),
    [draft, setDraft] = useState(""),
    [format, setFormat] = useState("workbench");
  const [mode, setMode] = useState<SendChat["mode"]>("manual"),
    [modelId, setModelId] = useState(""),
    [category, setCategory] = useState("auto");
  const [fallback, setFallback] = useState(false),
    [allowTextOnly, setAllowTextOnly] = useState(false);
  const pending = useRef<SendChat | undefined>(undefined),
    controllers = useRef(new Set<AbortController>()),
    generation = useRef(0),
    locked = useRef(false);
  const writable = !!capability?.enabled && !busy;
  const messages = session ? activeMessages(session) : [];
  const currentRequest = session?.requests.at(-1);

  async function operate(fn: (signal: AbortSignal) => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    const token = generation.current,
      controller = new AbortController();
    controllers.current.add(controller);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn(controller.signal);
      return true;
    } catch (e) {
      if (generation.current === token && !controller.signal.aborted)
        setError(e instanceof Error ? e.message : "chat_request_failed");
      return false;
    } finally {
      controllers.current.delete(controller);
      if (generation.current === token) {
        locked.current = false;
        setBusy(false);
      }
    }
  }
  useEffect(() => {
    setSession(undefined);
    setCapability(undefined);
    setList({ items: [], total: 0, offset: 0 });
    pending.current = undefined;
    if (!invalid)
      void operate(async (signal) => {
        const c = await client.capability(signal),
          l = await client.list(signal);
        if (signal.aborted) return;
        setCapability(c);
        setList(l);
        setModelId(c.models.find((m) => m.enabled)?.id ?? "");
        if (l.items[0]) {
          const s = await client.get(l.items[0].id, signal);
          if (!signal.aborted) {
            setSession(s);
            setTitle(s.title);
          }
        }
      });
    return () => {
      generation.current++;
      for (const c of controllers.current) c.abort();
      controllers.current.clear();
      locked.current = false;
    };
  }, [client, invalid]);
  async function refresh(signal: AbortSignal, offset = list.offset) {
    const l = await client.list(signal, offset);
    if (!signal.aborted) setList(l);
  }
  async function choose(id: string, signal: AbortSignal) {
    const s = await client.get(id, signal);
    if (!signal.aborted) {
      setSession(s);
      setTitle(s.title);
      pending.current = undefined;
    }
  }
  async function send(signal: AbortSignal, retry = false) {
    if (!session || !capability) return;
    const request: SendChat = pending.current ?? {
      id: crypto.randomUUID(),
      revision: session.revision,
      parentId: session.activeLeafId,
      text: retry ? "" : draft,
      mode,
      modelId,
      category,
      fallback,
      allowTextOnly,
    };
    pending.current = request;
    const next = await client.send(session, request, capability, signal);
    if (signal.aborted) return;
    setSession(next);
    pending.current = undefined;
    setDraft("");
    await refresh(signal);
    const record = next.requests.find((r) => r.id === request.id);
    setNotice(
      record?.status === "completed"
        ? "本轮回复已保存，可切换模型继续。"
        : "本轮未生成回复；用户消息与尝试记录已保存。可选择其他模型重试。",
    );
  }
  if (invalid) return <p role="alert">聊天入口无效。请从导航选择统一会话。</p>;
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold text-primary">
            <MessageSquare />
            统一会话
          </h1>
          <p className="mt-2 max-w-3xl text-sm leading-7 text-stone-600">
            把历史聊天带入同一会话，在下一轮切换模型，查看自动选择与失败回退记录。
            <a
              href={sample ? "#context?mode=sample" : "#context?mode=live"}
              className="ml-2 underline"
            >
              从资料库获取带引用的上下文
            </a>
            ，复制到消息中即可随会话保存。
          </p>
        </div>
        <a
          className={chatButton}
          href={sample ? "#chat?mode=live" : "#chat?mode=sample"}
        >
          {sample ? "切到本机会话" : "查看公开样例"}
        </a>
      </header>
      {sample && (
        <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
          公开样例只展示会话、分支和导出，编辑保存在当前浏览器。模型调用与外部格式导入需使用本机服务。
        </p>
      )}
      {capability && !capability.enabled && (
        <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
          服务当前只读。到连接状态停止服务，允许本次写入后重新启动，再刷新本页。
        </p>
      )}
      {error && (
        <div
          role="alert"
          className="rounded-xl bg-red-50 p-4 text-sm text-red-900"
        >
          <p>操作未完成：{error}</p>
          <p className="mt-1">
            若发送结果未确认，请先刷新会话；“重发同一请求”使用原请求
            ID，避免重复生成。变更模型前请先确认原请求状态。
          </p>
        </div>
      )}
      {notice && (
        <p
          role="status"
          className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900"
        >
          {notice}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <button
          className={chatButton}
          disabled={busy}
          onClick={() =>
            void operate(async (signal) => {
              const c = await client.capability(signal);
              setCapability(c);
              await refresh(signal);
              if (session) await choose(session.id, signal);
            })
          }
        >
          <RefreshCw size={14} className="mr-2 inline" />
          刷新会话与连接
        </button>
        <button
          className={chatButton}
          disabled={!writable}
          onClick={() =>
            void operate(async (signal) => {
              const s = await client.create("新会话", capability!, signal);
              setSession(s);
              setTitle(s.title);
              setDraft("");
              pending.current = undefined;
              await refresh(signal, 0);
            })
          }
        >
          新建会话
        </button>
      </div>
      {capability && (
        <ModelSettings
          models={capability.models}
          disabled={busy || !capability.enabled}
          sample={sample}
          save={async (models, secrets) => {
            const saved = await operate(async (signal) => {
              setCapability(
                await client.configure(models, secrets, capability, signal),
              );
              setNotice("模型配置已保存。");
            });
            if (!saved) throw Error("chat_config_failed");
          }}
        />
      )}
      <details className="rounded-2xl border border-stone-200 bg-white p-5">
        <summary className="cursor-pointer font-semibold text-primary">
          导入聊天记录
        </summary>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <label className="text-sm">
            来源格式
            <select
              className={chatInput}
              value={format}
              disabled={busy}
              onChange={(e) => setFormat(e.target.value)}
            >
              <option value="workbench">Knowledge JSON · 完整归档</option>
              <option value="openai">OpenAI messages JSON</option>
              <option value="chatgpt">ChatGPT conversations.json</option>
              <option value="claude">Claude conversations JSON</option>
            </select>
          </label>
          <label className="text-sm">
            选择 JSON 文件
            <input
              aria-label="选择聊天 JSON"
              className="block text-sm"
              type="file"
              accept=".json,application/json"
              disabled={!writable}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file)
                  void operate(async (signal) => {
                    if (file.size > MAX_CHAT_BYTES)
                      throw Error("chat_too_large");
                    const ids = await client.import(
                      format,
                      JSON.parse(await file.text()),
                      capability!,
                      signal,
                    );
                    await refresh(signal, 0);
                    if (ids[0]) await choose(ids[0], signal);
                    setNotice(
                      `已载入 ${ids.length} 个会话。请核对分支和导入提示。`,
                    );
                  });
              }}
            />
          </label>
        </div>
        <p className="mt-3 text-xs leading-6 text-stone-500">
          单次上传最多 4 MiB、50 个会话，每会话最多 2000
          条消息；转换后的原始记录也计入上限。已有 ID
          与导入内容不同会整体拒绝，避免覆盖历史。附件引用会保留，附件文件及客户端私有执行状态需另行迁移。
        </p>
      </details>
      <div className="grid items-start gap-5 xl:grid-cols-[260px_minmax(0,1fr)]">
        <aside
          aria-label="会话列表"
          className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4"
        >
          <h2 className="font-semibold text-primary">会话 · {list.total}</h2>
          {list.items.length === 0 && (
            <p className="text-sm text-stone-500">
              新建会话或导入聊天记录开始使用。
            </p>
          )}
          {list.items.map((s) => (
            <button
              key={s.id}
              disabled={busy}
              className={`w-full rounded-xl border p-3 text-left text-sm ${s.id === session?.id ? "border-amber-500 bg-amber-50" : "border-stone-200"}`}
              onClick={() => void operate((signal) => choose(s.id, signal))}
            >
              <span className="block break-words font-medium">{s.title}</span>
              <span className="mt-1 block text-xs text-stone-500">
                版本 {s.revision}
              </span>
            </button>
          ))}
          <div className="flex gap-2">
            <button
              className={chatButton}
              disabled={busy || list.offset === 0}
              onClick={() =>
                void operate((signal) =>
                  refresh(signal, Math.max(0, list.offset - 20)),
                )
              }
            >
              上一页
            </button>
            <button
              className={chatButton}
              disabled={busy || list.offset + 20 >= list.total}
              onClick={() =>
                void operate((signal) => refresh(signal, list.offset + 20))
              }
            >
              下一页
            </button>
          </div>
        </aside>
        <section aria-label="当前会话" className="min-w-0 space-y-4">
          {session ? (
            <>
              <div className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5">
                <div className="flex gap-2">
                  <label className="min-w-0 flex-1 text-sm">
                    会话标题
                    <input
                      className={chatInput}
                      value={title}
                      maxLength={160}
                      onChange={(e) => setTitle(e.target.value)}
                      disabled={busy}
                    />
                  </label>
                  <button
                    className={chatButton}
                    disabled={!writable || !title.trim()}
                    onClick={() =>
                      void operate(async (signal) => {
                        const s = await client.select(
                          session,
                          session.activeLeafId,
                          title,
                          capability!,
                          signal,
                        );
                        setSession(s);
                        await refresh(signal);
                      })
                    }
                  >
                    保存标题
                  </button>
                </div>
                <label className="block text-sm">
                  继续的分支
                  <select
                    className={chatInput}
                    value={session.activeLeafId ?? ""}
                    disabled={!writable}
                    onChange={(e) => {
                      const leaf = e.target.value || null;
                      void operate(async (signal) => {
                        setSession(
                          await client.select(
                            session,
                            leaf,
                            session.title,
                            capability!,
                            signal,
                          ),
                        );
                      });
                    }}
                  >
                    <option value="">空白分支 · 从头开始</option>
                    {session.messages.map((m, i) => (
                      <option key={m.id} value={m.id}>
                        {i + 1}. {m.role} · {m.content.slice(0, 55)}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="text-xs text-stone-500">
                  当前分支 {messages.length} 条，全部 {session.messages.length}{" "}
                  条。选择历史消息后发送会创建新的分支，已有消息保留。
                </p>
                {session.warnings.map((w, i) => (
                  <p key={i} className="text-xs leading-6 text-amber-800">
                    {w}
                  </p>
                ))}
              </div>
              <div aria-label="聊天消息" className="space-y-3">
                {messages.map((m) => (
                  <article
                    key={m.id}
                    className={`rounded-2xl border p-5 ${m.role === "user" ? "border-amber-200 bg-amber-50" : "border-stone-200 bg-white"}`}
                  >
                    <div className="mb-3 flex flex-wrap gap-2 text-xs text-stone-500">
                      <span className="font-semibold text-primary">
                        {m.role === "user"
                          ? "你"
                          : m.role === "assistant"
                            ? "助手"
                            : m.role}
                      </span>
                      {typeof m.metadata.modelId === "string" && (
                        <span>{m.metadata.modelId}</span>
                      )}
                      <span>{m.createdAt}</span>
                    </div>
                    <p className="whitespace-pre-wrap break-words text-sm leading-7">
                      {m.content ||
                        "此消息没有文本；原始内容保留在 JSON 归档中。"}
                    </p>
                  </article>
                ))}
              </div>
              <ChatComposer
                session={session}
                capability={capability}
                busy={busy}
                writable={writable}
                sample={sample}
                draft={draft}
                setDraft={setDraft}
                mode={mode}
                setMode={setMode}
                modelId={modelId}
                setModelId={setModelId}
                category={category}
                setCategory={setCategory}
                fallback={fallback}
                setFallback={setFallback}
                allowTextOnly={allowTextOnly}
                setAllowTextOnly={setAllowTextOnly}
                pending={pending.current}
                onSend={() => void operate((signal) => send(signal))}
                onRetry={() => void operate((signal) => send(signal, true))}
              />
              <ChatAttempts currentRequest={currentRequest} />
              <ChatExport session={session} busy={busy} />
            </>
          ) : (
            <div className="rounded-2xl border border-stone-200 bg-white p-8 text-sm text-stone-500">
              {busy ? "正在读取本机会话…" : "选择或新建一个会话。"}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
