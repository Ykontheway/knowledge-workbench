import { desktopApi } from "../desktop/api";
export async function workbenchFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const api = desktopApi();
  if (!api) return globalThis.fetch(path, init);
  init.signal?.throwIfAborted();
  const id = crypto.randomUUID();
  let body: Uint8Array | undefined;
  if (init.body != null) {
    if (typeof init.body === "string") body = new TextEncoder().encode(init.body);
    else if (init.body instanceof Blob) body = new Uint8Array(await init.body.arrayBuffer());
    else throw Error("desktop_body_rejected");
  }
  init.signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    let done = false;
    const abort = () => { if (done) return; done = true; api.cancel(id); reject(init.signal?.reason ?? new DOMException("Aborted", "AbortError")); };
    init.signal?.addEventListener("abort", abort, { once: true });
    const headers: Record<string, string> = {}; new Headers(init.headers).forEach((v, k) => { headers[k] = v; });
    api.request({ path, method: init.method || "GET", headers, body, id }).then(value => {
      if (done) return; done = true;
      try { resolve(new Response(new Uint8Array(value.body), { status: value.status, headers: value.headers })); } catch (error) { reject(error); }
    }, error => { if (!done) { done = true; reject(error); } }).finally(() => init.signal?.removeEventListener("abort", abort));
  });
}
