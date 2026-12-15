import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, cp, readFile, writeFile, rm, mkdir, symlink, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { installMcp, treeHash } from "./install-mcp.mjs";
test("运行时 hash 统一路径别名，保留内部链接并拒绝外部链接", async () => {
  const directory = await mkdtemp(join(tmpdir(), "knowledge-runtime-links-"));
  const source = join(directory, "source"), alias = join(directory, "alias");
  try {
    await mkdir(join(source, "inside"), { recursive: true });
    await writeFile(join(source, "inside/payload"), "runtime bytes");
    await symlink(await realpath(source), alias, process.platform === "win32" ? "junction" : "dir");
    await symlink(await realpath(join(source, "inside")), join(source, "linked"), process.platform === "win32" ? "junction" : "dir");
    assert.equal(await treeHash(alias), await treeHash(source));
    await mkdir(join(directory, "outside"));
    await symlink(await realpath(join(directory, "outside")), join(source, "external"), process.platform === "win32" ? "junction" : "dir");
    await assert.rejects(treeHash(alias), /runtime_symlink_external/);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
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
