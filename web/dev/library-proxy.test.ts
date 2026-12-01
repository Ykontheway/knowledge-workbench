import { describe, expect, it } from "vitest";
import { allowedLibraryPath } from "./library-proxy";

describe("只读资料列表代理白名单", () => {
  it.each(["sources", "documents?limit=20&offset=0", "documents?source_id=11111111-1111-4111-8111-111111111111"])("允许 %s", suffix => {
    expect(allowedLibraryPath(`/v1/workbench/library/${suffix}`)).toBe(true);
  });
  it.each(["sources?database=other", "sources?limit=1&limit=2", "sources?source_id=11111111-1111-4111-8111-111111111111", "documents?source_id=bad", "sources?offset=100001", "sources?limit=101", "sources?limit=0", "documents/../sources", "sources?offset=-1", "sources?offset=0?limit=1"])("拒绝 %s", suffix => {
    expect(allowedLibraryPath(`/v1/workbench/library/${suffix}`)).toBe(false);
  });
});
