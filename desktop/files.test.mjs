import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm, symlink } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { NativeFiles } from "./files.mjs";
test("中文目录、最近目录、取消无副作用、文件改动与符号链接拒绝", async () => {
  const root = await mkdtemp(join(tmpdir(), "knowledge-native-"));
  try {
    const directory = join(root, "中文 目录"), source = join(directory, "原文 说明.md"); await mkdir(directory);
    await writeFile(source, "# 中文\n\nknowledge 中文 🧪 内容。"); await writeFile(join(directory, "private.bin"), "binary"); await mkdir(join(directory, "子目录"));
    const files = new NativeFiles(join(root, "recent.json")), result = await files.register([directory]);
    assert.equal(result.files.length, 1); assert.equal(result.skipped, 2); assert.equal(result.files[0].name, "原文 说明.md");
    const token = result.files[0].token; assert.match(new TextDecoder().decode(await files.bytes(token)), /中文 🧪/);
    assert.deepEqual((await files.recent()).map(v => v.name), ["中文 目录"]);
    const canceled = await files.choose({ showOpenDialog: async () => ({ canceled: true, filePaths: [] }) }, {}, "files");
    assert.equal(canceled.canceled, true); assert.match(new TextDecoder().decode(await files.bytes(token)), /knowledge/);
    await assert.rejects(files.bytes(source));
    await writeFile(source, "changed"); await assert.rejects(files.bytes(token), /file_changed/);
    if (process.platform !== "win32") { await symlink(source, join(directory, "link.md")); assert.equal((await files.register([join(directory, "link.md")])).files.length, 0); }
  } finally { await rm(root, { recursive: true, force: true }); }
});
