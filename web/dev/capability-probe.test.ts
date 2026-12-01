import { describe, expect, it, vi } from "vitest";
import { connectionReport } from "./connection-proxy";
import { PROBE_QUERY } from "./capability-probe";
import { parseRuntimeDiagnostic } from "../src/entry/diagnostic-types";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const config = { hostname: "127.0.0.1", port: 8000, apiKey: "test-server-only-key" };
const health = () => json({ status: "ok", version: "0.1.0" });
const management = () => json({ items: [], total: 0, limit: 1, offset: 0 });
const packet = { query: PROBE_QUERY, mode: "lexical", max_chars: 0, context_text: "", used_chars: 0, blocks: [], skipped: [], missing_vector_ids: [] };

describe("能力探测", () => {
  it("真实调用通过才报告上下文可用；不转发证据和凭据", async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValueOnce(health()).mockResolvedValueOnce(management()).mockResolvedValueOnce(json(packet));
    const report = await connectionReport(config, transport);
    expect(report.capabilities).toEqual({ managementRead: "available", lexicalContext: "available" });
    expect(transport.mock.calls[2]?.[1]).toMatchObject({ method: "POST", redirect: "error" });
    expect(JSON.parse(transport.mock.calls[2]?.[1]?.body as string)).toMatchObject({ mode: "lexical", max_chars: 0 });
    expect(JSON.stringify(report)).not.toContain(config.apiKey);
    expect(JSON.stringify(report)).not.toContain(PROBE_QUERY);
  });
  it.each([400, 401, 404, 503])("上下文返回 %s 时管理仍可读，检索不可用", async status => {
    const transport = vi.fn<typeof fetch>().mockResolvedValueOnce(health()).mockResolvedValueOnce(management()).mockResolvedValueOnce(json({ error: config.apiKey }, status));
    const report = await connectionReport(config, transport);
    expect(report.state).toBe("ready");
    expect(report.capabilities?.lexicalContext).toBe("unavailable");
    expect(JSON.stringify(report)).not.toContain(config.apiKey);
  });
  it("非法 200 或网络异常保持未验证", async () => {
    for (const response of [json({ unrelated: true }), Promise.reject(new Error("network"))]) {
      const transport = vi.fn<typeof fetch>().mockResolvedValueOnce(health()).mockResolvedValueOnce(management()).mockImplementationOnce(() => Promise.resolve(response));
      expect((await connectionReport(config, transport)).capabilities?.lexicalContext).toBe("unknown");
    }
  });
  it("外部服务不能凭版本推断本机 Python 和 FTS5", async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValueOnce(health()).mockResolvedValueOnce(management()).mockResolvedValueOnce(json(packet));
    expect((await connectionReport(config, transport)).runtime).toBeNull();
  });
  it("未配置时全部能力保持未验证", async () => {
    expect((await connectionReport(undefined)).capabilities).toEqual({ managementRead: "unknown", lexicalContext: "unknown" });
  });
});

describe("运行时报告边界", () => {
  const runtime = { schemaVersion: 1, status: "ready", pythonVersion: "3.11.15", packageVersion: "0.1.0", platform: "linux", architecture: "x86_64", frozen: false,
    checks: { python: "ready", package: "ready", api: "ready", fts5: "ready", mcp: "missing" } };
  it("丢弃非白名单字段，FTS5 失败不能伪装 ready", () => {
    expect(parseRuntimeDiagnostic({ ...runtime, secret: config.apiKey })).toEqual(runtime);
    expect(parseRuntimeDiagnostic({ ...runtime, checks: { ...runtime.checks, fts5: "missing" } })).toBeNull();
    expect(parseRuntimeDiagnostic({ ...runtime, platform: config.apiKey })).toBeNull();
  });
});
