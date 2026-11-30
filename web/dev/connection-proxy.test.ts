import { describe, expect, it, vi } from "vitest";
import { connectionReport } from "./connection-proxy";

const config = { hostname: "127.0.0.1", port: 8000, apiKey: "test-runtime-only-key" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("真实连接报告的协议边界", () => {
  it("没有本机配置时不请求任何服务", async () => {
    const transport = vi.fn<typeof fetch>();
    expect(await connectionReport(undefined, transport)).toMatchObject({ state: "unconfigured", backendVersion: null });
    expect(transport).not.toHaveBeenCalled();
  });
  it("只有健康与认证管理读取均通过才报告 ready，零任务也是有效响应", async () => {
    const transport = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ status: "ok", version: "0.1.0" }))
      .mockResolvedValueOnce(json({ items: [], total: 0, limit: 1, offset: 0 }));
    const report = await connectionReport(config, transport);
    expect(report.state).toBe("ready");
    expect(transport.mock.calls[0]?.[1]?.headers).toEqual({ accept: "application/json" });
    expect(transport.mock.calls[1]?.[1]?.headers).toEqual({ accept: "application/json", authorization: `Bearer ${config.apiKey}` });
    expect(JSON.stringify(report)).not.toContain(config.apiKey);
  });
  it.each([401, 403, 404, 503])("健康成功但管理接口 %s 不被报告为 ready", async status => {
    const transport = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ status: "ok", version: "0.1.0" }))
      .mockResolvedValueOnce(json({ error: config.apiKey }, status));
    const report = await connectionReport(config, transport);
    expect(report.state).toBe(status === 401 || status === 403 ? "unauthorized" : "degraded");
    expect(JSON.stringify(report)).not.toContain(config.apiKey);
  });
  it("网络断开会报告 offline，不反射底层异常", async () => {
    const report = await connectionReport(config, vi.fn<typeof fetch>().mockRejectedValue(new Error(config.apiKey)));
    expect(report.state).toBe("offline");
    expect(JSON.stringify(report)).not.toContain(config.apiKey);
  });
  it("版本不匹配时不继续认证读取", async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValue(json({ status: "ok", version: "0.2.0" }));
    expect((await connectionReport(config, transport)).state).toBe("incompatible");
    expect(transport).toHaveBeenCalledTimes(1);
  });
  it("管理 200 的无效结构不能伪装已连接", async () => {
    const transport = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ status: "ok", version: "0.1.0" }))
      .mockResolvedValueOnce(json({ items: "not-a-page" }));
    expect((await connectionReport(config, transport)).state).toBe("degraded");
  });
});
