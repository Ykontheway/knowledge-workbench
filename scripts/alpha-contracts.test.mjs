import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { assertArtifacts, assertInstalledApp, verifyReleaseSet } from "./alpha-contracts.mjs";

const version = "0.1.0-alpha.1", sourceCommit = "a".repeat(40);
const expected = { version, sourceCommit, platform: "darwin", architecture: "arm64" };
const manifest = () => ({ schemaVersion: 1, coreVersion: "0.1.0", ...expected, nativeAppSmoke: true, signing: "ad-hoc", signatureVerified: true, artifacts: ["zip", "dmg"].map(extension => ({ file: `knowledge-workbench-${version}-darwin-arm64.${extension}`, bytes: 1, sha256: "b".repeat(64) })) });
const acceptance = () => ({ schemaVersion: 1, status: "passed", ...expected, checks: ["packaged_electron"], installedFromArchive: true });

test("候选必须包含平台要求的安装包，拒绝空、缺失、重复与越界文件名", () => {
  assertArtifacts(manifest());
  for (const artifacts of [[], manifest().artifacts.slice(0, 1), [manifest().artifacts[0], manifest().artifacts[0]], [{ ...manifest().artifacts[0], file: "../escape.zip" }, manifest().artifacts[1]]]) {
    assert.throws(() => assertArtifacts({ ...manifest(), artifacts }));
  }
});
test("应用自身版本与源码必须匹配候选和根元数据", () => {
  assertInstalledApp(acceptance(), manifest(), expected);
  assert.throws(() => assertInstalledApp({ ...acceptance(), version: "0.1.0-d21" }, manifest(), expected));
  assert.throws(() => assertInstalledApp({ ...acceptance(), sourceCommit: "c".repeat(40) }, manifest(), expected));
  assert.throws(() => assertInstalledApp(acceptance(), { ...manifest(), version: "0.1.0-d21" }, expected));
});
test("完整发行集合必须绑定相同源码、真实文件及独立人工记录", async () => {
  // Synthetic fixtures only test gate rejection; they are never used as user acceptance.
  const directory = await mkdtemp(join(tmpdir(), "knowledge-alpha-contracts-"));
  try {
    const platforms = ["darwin-arm64", "darwin-x64", "win32-x64"], receipts = {};
    for (const platform of platforms) {
      const [os, architecture] = platform.split("-"), item = { ...manifest(), platform: os, architecture, artifacts: [] };
      for (const extension of os === "darwin" ? ["zip", "dmg"] : ["zip"]) {
        const file = `knowledge-workbench-${version}-${platform}.${extension}`, bytes = Buffer.from(`fixture ${platform} ${extension}`);
        await writeFile(join(directory, file), bytes); item.artifacts.push({ file, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") });
      }
      await writeFile(join(directory, `knowledge-workbench-${version}-${platform}.json`), JSON.stringify(item));
      await writeFile(join(directory, `acceptance-${platform}.json`), JSON.stringify({ ...acceptance(), platform: os, architecture }));
      receipts[platform] = { status: "passed", nativeDialogVerified: true, inputMethodVerified: true, highDpiVerified: true, shortcutsVerified: true, upgradeVerified: true };
    }
    const user = { schemaVersion: 1, version, sourceCommit, crossClientProvenanceReviewed: true, crossClientSameEvidenceConfirmed: true, platforms: receipts };
    await writeFile(join(directory, "user-acceptance.json"), JSON.stringify(user));
    assert.equal((await verifyReleaseSet(directory, { version, sourceCommit })).status, "ready_for_review");
    await assert.rejects(verifyReleaseSet(directory, { version, sourceCommit: "c".repeat(40) }));
    const path = join(directory, `knowledge-workbench-${version}-darwin-arm64.json`), original = await readFile(path, "utf8");
    await writeFile(path, JSON.stringify({ ...JSON.parse(original), artifacts: [] })); await assert.rejects(verifyReleaseSet(directory, { version, sourceCommit })); await writeFile(path, original);
    await writeFile(join(directory, "user-acceptance.json"), JSON.stringify({ ...user, crossClientSameEvidenceConfirmed: false }));
    await assert.rejects(verifyReleaseSet(directory, { version, sourceCommit }));
    await writeFile(join(directory, "user-acceptance.json"), JSON.stringify(user));
    await writeFile(join(directory, `knowledge-workbench-${version}-win32-x64.zip`), "tampered");
    await assert.rejects(verifyReleaseSet(directory, { version, sourceCommit }));
  } finally { await rm(directory, { recursive: true, force: true }); }
});
