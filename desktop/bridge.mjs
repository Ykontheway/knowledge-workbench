const prefixes = ["/v1/workbench/chat/", "/v1/workbench/library/", "/v1/workbench/imports", "/v1/workbench/tasks", "/v1/workbench/tools/", "/v1/workbench/evidence/", "/v1/workbench/documents/", "/v1/workbench/history/", "/v1/workbench/diff", "/v1/management/"];
export const MAX_BODY = 1024 * 1024;
export function validateRequest(value) {
  if (!value || typeof value !== "object" || Object.keys(value).some(k => !["path", "method", "headers", "body", "id"].includes(k))) throw Error("desktop_request_rejected");
  const { path, method = "GET", headers = {}, body, id } = value;
  if (typeof path !== "string" || path.length > 4096 || /[#\\\s\x00-\x1f]/.test(path) || path.startsWith("//") || path.includes("..") || !["GET", "POST"].includes(method) || typeof id !== "string" || !/^[a-f0-9-]{36}$/.test(id)) throw Error("desktop_request_rejected");
  if (!(path === "/__workbench/status" || ["/v1/workbench/search", "/v1/workbench/context"].includes(path) || prefixes.some(p => path.startsWith(p)))) throw Error("desktop_route_rejected");
  if (!headers || typeof headers !== "object" || Array.isArray(headers)) throw Error("desktop_headers_rejected");
  const allowed = ["accept", "content-type", "x-knowledge-intent", "x-knowledge-library", "x-knowledge-request"];
  for (const [name, content] of Object.entries(headers)) if (!allowed.includes(name) || typeof content !== "string" || content.length > 1024 || /[\x00-\x1f\x7f]/.test(content)) throw Error("desktop_headers_rejected");
  const bytes = body === undefined ? undefined : body instanceof Uint8Array ? Buffer.from(body) : null;
  if (bytes === null || (bytes && (bytes.length > (path.startsWith("/v1/workbench/chat/") ? 4 * MAX_BODY : MAX_BODY) || method === "GET" && bytes.length))) throw Error("desktop_body_rejected");
  return { path, method, headers, bytes, id };
}
export function trustedFrame(event, window) {
  return !!window && !window.isDestroyed() && event.sender === window.webContents && event.senderFrame === window.webContents.mainFrame && event.senderFrame?.url.split("#")[0] === "knowledge://app/index.html";
}

export class RequestBridge {
  active = new Map();
  constructor(host) { this.host = host; }
  async request(value) {
    const v = validateRequest(value);
    if (this.active.size >= 12 || this.active.has(v.id) || this.host.state !== "ready") throw Error("desktop_service_unavailable");
    const controller = new AbortController(); this.active.set(v.id, controller);
    try {
      const response = await fetch(`http://127.0.0.1:${this.host.webPort}${v.path}`, { method: v.method, body: v.bytes, redirect: "error", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(v.path.startsWith("/v1/workbench/chat/") ? 150_000 : 55_000)]), headers: { ...v.headers, "X-Workbench-Gateway": this.host.gatewayKey, Origin: `http://127.0.0.1:${this.host.webPort}` } });
      const reader = response.body?.getReader(), chunks = []; let size = 0;
      if (reader) try { while (true) { const { done, value: chunk } = await reader.read(); if (done) break; size += chunk.length; if (size > 8 * 1024 * 1024) throw Error("desktop_response_large"); chunks.push(Buffer.from(chunk)); } } finally { await reader.cancel().catch(() => {}); }
      const bytes = Buffer.concat(chunks);
      // Credentials never cross the bridge, even if an upstream accidentally reflects them.
      const text = bytes.toString("utf8");
      if (Object.values(this.host.keys).some(key => text.includes(key))) throw Error("desktop_response_rejected");
      return { status: response.status, headers: { "content-type": response.headers.get("content-type") || "application/json" }, body: new Uint8Array(bytes) };
    } finally { this.active.delete(v.id); }
  }
  cancel(id) { if (typeof id === "string") this.active.get(id)?.abort(); }
  close() { for (const controller of this.active.values()) controller.abort(); }
}
