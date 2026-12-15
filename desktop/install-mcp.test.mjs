import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, cp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { installMcp } from "./install-mcp.mjs";
test("冻结运行时稳定入口、安装指针更新、旧版保留与篡改拒绝", { timeout: 100000, skip: !process.env.KNOWLEDGE_RUNTIME }, async () => {
  const directory = await mkdtemp(join(tmpdir(), "knowledge-upgrade-"));
  try {
    const source = dirname(process.env.KNOWLEDGE_RUNTIME), installation = join(directory, "安装 目录"), nextSource = join(directory, "next-runtime");
    const first = await installMcp(source, installation), before = JSON.parse(await readFile(join(installation, "current.json"), "utf8"));
    const again = await installMcp(source, installation); assert.deepEqual(again, first);
    await cp(source, nextSource, { recursive: true, verbatimSymlinks: true }); await writeFile(join(nextSource, "upgrade-fixture.txt"), "new release identity\n");
    const second = await installMcp(nextSource, installation), after = JSON.parse(await readFile(join(installation, "current.json"), "utf8"));
    assert.deepEqual(second, first); assert.notEqual(before.release, after.release);
    assert((await readFile(join(installation, "runtimes", before.release, process.platform === "win32" ? "knowledge-runtime.exe" : "knowledge-runtime"))).length > 0);
    await writeFile(join(installation, "runtimes", after.release, "upgrade-fixture.txt"), "changed");
    await assert.rejects(installMcp(nextSource, installation), /runtime_installation_changed/);
    assert.deepEqual(JSON.parse(await readFile(join(installation, "current.json"), "utf8")), after);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
