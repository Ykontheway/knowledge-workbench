import { expect, it } from "vitest";
import { absolutePath, validateConfigs, validateDiagnosis, toolNames } from "./contracts";
import { examplePaths, template } from "./templates";
import { parseHashRoute } from "../management/route";
import { previewRouteAllowed } from "../preview";
it("macOS 和 Windows JSON 参数保留空格且拒绝非绝对路径", () => {
  for (const platform of ["mac", "windows"] as const) {
    const paths = examplePaths(platform), value = template(paths, platform);
    expect(value.clients[0]!.config).toEqual(value.clients[1]!.config);
    expect(value.clients[0]!.config.mcpServers.knowledge.args.at(-1)).toBe(paths.library);
    for (const path of ["relative/python", "../escape", "\u0000", platform === "mac" ? "/a/../b" : "C:\\a\\..\\b"]) expect(absolutePath(path, platform)).toBe(false);
    expect(() => template({ ...paths, command: "python" }, platform)).toThrow();
  }
  const paths = { ...examplePaths("windows"), database: "C:\\Knowledge files\\中文 资料库.db" };
  expect(JSON.parse(JSON.stringify(template(paths, "windows"))).clients[0].config.mcpServers.knowledge.args[3]).toBe(paths.database);
});
it("配置和诊断响应校验当前库、任务版本和只读范围", () => {
  const config = template(examplePaths("mac"), "mac");
  expect(() => validateConfigs({ ...config, readOnly: false })).toThrow();
  const changed = structuredClone(config); changed.clients[0]!.config.mcpServers.knowledge.args[5] = "a".repeat(64);
  expect(() => validateConfigs(changed)).toThrow();
  const report = { schemaVersion: 1, scope: "host-stdio", clientVerified: false, libraryId: config.libraryId, status: "passed", error: null, tools: toolNames, checks: ["initialize", "search"], hitCount: 0, checkedAt: new Date().toISOString() };
  expect(validateDiagnosis(report, config.libraryId).clientVerified).toBe(false);
  for (const invalid of [{ ...report, clientVerified: true }, { ...report, tools: toolNames.slice(1) }, { ...report, libraryId: "a".repeat(64) }]) expect(() => validateDiagnosis(invalid, config.libraryId)).toThrow();
  expect(() => validateDiagnosis(report, config.libraryId, "01300000-0000-4000-8000-000000000001", 1)).toThrow();
});
it("公开工具页不放行 live，地址栏仅接受任务 ID 和版本", () => {
  expect(previewRouteAllowed(parseHashRoute("#tools?mode=sample"), true)).toBe(true);
  expect(previewRouteAllowed(parseHashRoute("#tools?mode=live"), true)).toBe(false);
  for (const hash of ["#tools?command=private", "#tools?mode=sample&body=private", "#tools?mode=sample&mode=live", "#tools?task=01300000-0000-4000-8000-000000000001", "#tools?task=01300000-0000-4000-8000-000000000001&revision=01"]) expect(parseHashRoute(hash)).toEqual({ view: "tools", kind: "invalid" });
});
