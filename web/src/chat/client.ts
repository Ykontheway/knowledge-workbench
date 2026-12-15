import { workbenchFetch } from "../shared/workbenchFetch";
import { readBoundedBytes } from "../shared/readBoundedBytes";
import { checkConnection } from "../entry/connection-client";
import {
  MAX_CHAT_BYTES,
  validateSession,
  type ChatCapability,
  type ChatList,
  type ChatSession,
  type ModelProfile,
  type SendChat,
} from "./contracts";
import { sampleCapability, sampleSession } from "./sample";
const prefix = "/v1/workbench/chat",
  storageKey = "knowledge-chat-samples:v1";
export class ChatClient {
  private samples: ChatSession[];
  private storageError = "";
  constructor(readonly sample: boolean) {
    this.samples = [sampleSession()];
    if (sample)
      try {
        const stored = localStorage.getItem(storageKey);
        if (stored !== null) {
          const value: unknown = JSON.parse(stored);
          if (!Array.isArray(value) || value.length > 50) throw Error();
          this.samples = value.map(validateSession);
        }
      } catch {
        this.storageError = "chat_sample_storage_invalid";
      }
  }
  private persist(next: ChatSession[]) {
    const encoded = JSON.stringify(next);
    if (new TextEncoder().encode(encoded).length > MAX_CHAT_BYTES)
      throw Error("chat_too_large");
    try {
      localStorage.setItem(storageKey, encoded);
      this.samples = next;
    } catch {
      throw Error("chat_sample_storage_unavailable");
    }
  }
  private async request(
    path: string,
    signal: AbortSignal,
    capability?: ChatCapability,
    body?: unknown,
  ): Promise<unknown> {
    if (this.sample) throw Error("chat_live_disabled");
    if (body !== undefined && !capability?.enabled)
      throw Error("chat_disabled");
    const encoded = body === undefined ? undefined : JSON.stringify(body);
    if (encoded && new TextEncoder().encode(encoded).length > MAX_CHAT_BYTES)
      throw Error("chat_too_large");
    const response = await workbenchFetch(prefix + path, {
      method: encoded === undefined ? "GET" : "POST",
      body: encoded,
      signal,
      credentials: "omit",
      redirect: "error",
      headers:
        encoded === undefined
          ? { accept: "application/json" }
          : {
              "content-type": "application/json",
              "x-knowledge-intent": "chat-write",
              "x-knowledge-library": capability!.libraryId,
            },
    });
    const raw = await readBoundedBytes(response, 8 * 1024 * 1024);
    let value: unknown;
    try {
      value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw));
    } catch {
      throw Error(`chat_http_${response.status}`);
    }
    if (!response.ok)
      throw Error(
        (value as { error?: string; detail?: string })?.error ??
          (value as { detail?: string })?.detail ??
          `chat_http_${response.status}`,
      );
    if (!response.headers.get("content-type")?.startsWith("application/json"))
      throw Error("chat_response_invalid");
    return value;
  }
  async capability(signal: AbortSignal): Promise<ChatCapability> {
    if (this.storageError) throw Error(this.storageError);
    if (this.sample) return structuredClone(sampleCapability);
    const connection = await checkConnection(signal);
    if (connection.state !== "ready")
      throw Error(`chat_connection_${connection.state}`);
    const value = (await this.request(
      "/capabilities",
      signal,
    )) as ChatCapability;
    if (
      value?.schemaVersion !== 1 ||
      !/^[a-f0-9]{64}$/.test(value.libraryId) ||
      typeof value.enabled !== "boolean" ||
      !Array.isArray(value.models)
    )
      throw Error("chat_response_invalid");
    return value;
  }
  async list(signal: AbortSignal, offset = 0): Promise<ChatList> {
    if (this.sample)
      return {
        items: this.samples.slice(offset, offset + 20),
        total: this.samples.length,
        offset,
      };
    const value = (await this.request(
      `/sessions?offset=${offset}`,
      signal,
    )) as ChatList;
    if (
      !value ||
      !Array.isArray(value.items) ||
      !Number.isSafeInteger(value.total)
    )
      throw Error("chat_response_invalid");
    return value;
  }
  async get(id: string, signal: AbortSignal): Promise<ChatSession> {
    if (this.sample) {
      const s = this.samples.find((s) => s.id === id);
      if (!s) throw Error("chat_not_found");
      return structuredClone(s);
    }
    return validateSession(await this.request(`/sessions/${id}`, signal));
  }
  async create(
    title: string,
    capability: ChatCapability,
    signal: AbortSignal,
  ): Promise<ChatSession> {
    if (this.sample) {
      const s: ChatSession = {
        ...sampleSession(),
        id: crypto.randomUUID(),
        title,
        messages: [],
        requests: [],
        activeLeafId: null,
        source: { format: "sample" },
      };
      this.persist([s, ...this.samples]);
      return structuredClone(s);
    }
    return validateSession(
      await this.request("/sessions", signal, capability, { title }),
    );
  }
  async select(
    session: ChatSession,
    leaf: string | null,
    title: string,
    capability: ChatCapability,
    signal: AbortSignal,
  ): Promise<ChatSession> {
    if (this.sample) {
      const s = {
        ...session,
        activeLeafId: leaf,
        title,
        revision: session.revision + 1,
      };
      validateSession(s);
      this.persist(this.samples.map((v) => (v.id === s.id ? s : v)));
      return structuredClone(s);
    }
    return validateSession(
      await this.request(`/sessions/${session.id}`, signal, capability, {
        revision: session.revision,
        activeLeafId: leaf,
        title,
      }),
    );
  }
  async configure(
    models: ModelProfile[],
    secrets: Record<string, string>,
    capability: ChatCapability,
    signal: AbortSignal,
  ): Promise<ChatCapability> {
    if (this.sample) throw Error("chat_live_disabled");
    return (await this.request("/models", signal, capability, {
      models: models.map(({ credentialsReady: _ready, ...p }) => p),
      secrets,
    })) as ChatCapability;
  }
  async import(
    format: string,
    data: unknown,
    capability: ChatCapability,
    signal: AbortSignal,
  ): Promise<string[]> {
    if (this.sample) {
      if (format !== "workbench")
        throw Error("chat_sample_import_workbench_only");
      const raw = data as { format?: string; sessions?: unknown[] };
      const sessions = (
        raw?.format === "knowledge-chat-archive" && Array.isArray(raw.sessions)
          ? raw.sessions
          : [data]
      ).map(validateSession);
      if (sessions.length > 50) throw Error("chat_too_large");
      for (const s of sessions) {
        const existing = this.samples.find((v) => v.id === s.id);
        if (existing && JSON.stringify(existing) !== JSON.stringify(s))
          throw Error("chat_import_conflict");
      }
      this.persist([
        ...sessions.filter((s) => !this.samples.some((v) => v.id === s.id)),
        ...this.samples,
      ]);
      return sessions.map((s) => s.id);
    }
    const value = (await this.request("/import", signal, capability, {
      format,
      data,
    })) as { importedIds: string[] };
    if (!Array.isArray(value.importedIds)) throw Error("chat_response_invalid");
    return value.importedIds;
  }
  async send(
    session: ChatSession,
    request: SendChat,
    capability: ChatCapability,
    signal: AbortSignal,
  ): Promise<ChatSession> {
    if (this.sample) throw Error("chat_sample_no_model_calls");
    return validateSession(
      await this.request(
        `/sessions/${session.id}/send`,
        signal,
        capability,
        request,
      ),
    );
  }
}
