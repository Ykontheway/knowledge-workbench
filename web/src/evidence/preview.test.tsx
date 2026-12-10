// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { webcrypto, createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sampleSearch } from "../search/sample";
import { evidenceHash } from "./route";
import raw from "./sample.generated.json";
vi.mock("../preview", async () => ({ ...await vi.importActual<typeof import("../preview")>("../preview"), isReplayPreview: () => true }));
import App from "../App";
let container: HTMLDivElement, root: Root;
beforeEach(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; vi.stubGlobal("crypto", webcrypto); container = document.createElement("div"); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; vi.unstubAllGlobals(); });
it("完整证据回放来自同一快照，并且每个段落具有真实锚点", () => {
  expect(raw.snapshotSha256).toBe(createHash("sha256").update(readFileSync(new NodeURL("../../../demo/snapshot.json", import.meta.url))).digest("hex"));
  expect(raw.packets).toHaveLength(29);
  for (const packet of raw.packets) {
    expect(packet.evidence.revision_ids.length).toBeGreaterThan(0);
    expect(createHash("sha256").update(packet.evidence.text).digest("hex")).toBe(packet.evidence.content_hash);
    expect(packet.document.locator).not.toContain("/tmp/");
  }
});
it("实际 App 的公开检索链接进入完整证据，没有本机请求和个人输入", async () => {
  const transport = vi.fn<typeof fetch>(); vi.stubGlobal("fetch", transport); window.history.replaceState(null, "", "#search?mode=sample");
  await act(async () => root.render(createElement(App)));
  await act(async () => container.querySelector<HTMLButtonElement>("button[type=submit]")!.click());
  const href = container.querySelector<HTMLAnchorElement>("a[href^='#evidence/']")!.getAttribute("href")!;
  await act(async () => { window.location.hash = href; window.dispatchEvent(new HashChangeEvent("hashchange")); });
  await vi.waitFor(async () => { await act(async () => { await new Promise(done => setTimeout(done, 0)); }); expect(container.querySelector("section[aria-label='完整证据原文'] pre")).not.toBeNull(); });
  expect(container.textContent).toContain("证据详情"); expect(container.querySelector("a[href*='tab=documents&source=']")).not.toBeNull();
  expect(container.querySelector("input")).toBeNull(); expect(transport).not.toHaveBeenCalled();
});
it("公开站点的本机证据深链接被阻断", async () => {
  const search = sampleSearch("健康检查"); const href = evidenceHash(search.hits[0]!, { mode: "live", id: "a".repeat(64) });
  const transport = vi.fn<typeof fetch>(); vi.stubGlobal("fetch", transport); window.history.replaceState(null, "", href);
  await act(async () => root.render(createElement(App)));
  expect(container.textContent).toContain("此预览仅开放静态回放"); expect(container.querySelector("pre")).toBeNull(); expect(transport).not.toHaveBeenCalled();
});
