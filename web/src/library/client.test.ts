import { describe, expect, it, vi, afterEach } from "vitest";
import { loadLibraryPage, validateLibraryPage } from "./client";
import { libraryHash, parseLibraryRoute, type LibraryBrowseRoute } from "./route";
import { sampleLibraryPage } from "./sample";

const route: LibraryBrowseRoute = { view: "library", kind: "browse", mode: "sample", resource: "documents", limit: 2, offset: 0 };
afterEach(() => vi.unstubAllGlobals());

describe("资料库的数据模式与契约", () => {
  it("固定公开样例分页不访问网络，含历史版本且返回真实数量", async () => {
    const transport = vi.fn<typeof fetch>(); vi.stubGlobal("fetch", transport);
    const first = await loadLibraryPage(route, true, new AbortController().signal);
    const second = sampleLibraryPage({ ...route, offset: 2 });
    expect(first.total).toBe(4); expect(first.items).toHaveLength(2); expect(second.items).toHaveLength(2);
    expect(new Set([...first.items, ...second.items].map(item => item.id)).size).toBe(4);
    expect(first.library.databasePath).toBeNull(); expect(transport).not.toHaveBeenCalled();
  });
  it("公开构建禁止读取本机模式，即使调用者绕过路由", async () => {
    const transport = vi.fn<typeof fetch>(); vi.stubGlobal("fetch", transport);
    await expect(loadLibraryPage({ ...route, mode: "live" }, true, new AbortController().signal)).rejects.toThrow("library_live_disabled");
    expect(transport).not.toHaveBeenCalled();
  });
  it.each(["library", "resource", "count", "duplicate", "source", "checksum"])("%s 无效数据不能展示为成功列表", field => {
    const page = structuredClone(sampleLibraryPage(route)) as unknown as Record<string, any>;
    if (field === "library") page.library.mode = "live";
    if (field === "resource") page.resource = "sources";
    if (field === "count") page.total = 0;
    if (field === "duplicate") page.items[1] = page.items[0];
    if (field === "source") page.items[0].sourceId = "wrong";
    if (field === "checksum") page.items[0].checksum = "wrong";
    expect(() => validateLibraryPage(page, route)).toThrow("library_invalid_response");
  });
  it.each(["#library?database=other.db", "#library?mode=live&mode=sample", "#library?offset=-1", "#library?offset=100001", "#library?limit=101", "#library?source=wrong", "#library?tab=documents&source=%2fetc", "#library?mode=sample?tab=sources"])("无效路由 %s 被拒绝", hash => {
    expect(parseLibraryRoute(hash).kind).toBe("invalid");
  });
  it("来源选择、页大小与 offset 在 hash 中保留，可刷新恢复", () => {
    const sourceId = sampleLibraryPage({ ...route, resource: "sources" }).items[0]!.id;
    const expected = { ...route, sourceId, limit: 10, offset: 20 };
    expect(parseLibraryRoute(libraryHash(expected))).toEqual(expected);
  });
});
