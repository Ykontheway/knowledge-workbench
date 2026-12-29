import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";

export function sourceCommit(repository) {
  const result = spawnSync("git", ["rev-parse", "HEAD"], { cwd: repository, encoding: "utf8", windowsHide: true });
  assert.equal(result.status, 0, "source_commit_required");
  const commit = result.stdout.trim(); assert.match(commit, /^[a-f0-9]{40}$/); return commit;
}

export function assertArtifacts(manifest) {
  const platform = `${manifest.platform}-${manifest.architecture}`;
  assert(["darwin-arm64", "darwin-x64", "win32-x64", "linux-x64"].includes(platform), "unsupported_platform");
  const extensions = manifest.platform === "darwin" ? ["dmg", "zip"] : ["zip"];
  const expected = extensions.map(extension => `knowledge-workbench-${manifest.version}-${platform}.${extension}`);
  assert(Array.isArray(manifest.artifacts), "artifacts_required");
  assert.deepEqual(manifest.artifacts.map(item => item.file).sort(), expected.sort(), "required_artifact_set");
  for (const artifact of manifest.artifacts) {
    assert.match(artifact.sha256, /^[a-f0-9]{64}$/, "artifact_hash_required");
    assert(Number.isSafeInteger(artifact.bytes) && artifact.bytes > 0, "artifact_size_required");
  }
}

export function assertInstalledApp(acceptance, manifest, expected) {
  assert.equal(manifest.schemaVersion, 1); assert.equal(acceptance.schemaVersion, 1);
  assert.equal(acceptance.status, "passed");
  for (const key of ["version", "platform", "architecture", "sourceCommit"]) {
    assert.equal(manifest[key], expected[key], `manifest_${key}_mismatch`);
    assert.equal(acceptance[key], expected[key], `application_${key}_mismatch`);
  }
  assert.match(manifest.sourceCommit, /^[a-f0-9]{40}$/); assert.equal(manifest.coreVersion, "0.1.0");
  assert(Array.isArray(acceptance.checks) && acceptance.checks.length > 0, "application_checks_required");
}

export async function verifyReleaseSet(directory, expected) {
  const platforms = ["darwin-arm64", "darwin-x64", "win32-x64"];
  const user = JSON.parse(await readFile(join(directory, "user-acceptance.json"), "utf8"));
  assert.equal(user.schemaVersion, 1); assert.equal(user.version, expected.version); assert.equal(user.sourceCommit, expected.sourceCommit);
  assert.equal(user.crossClientProvenanceReviewed, true); assert.equal(user.crossClientSameEvidenceConfirmed, true);
  for (const platform of platforms) {
    const manifest = JSON.parse(await readFile(join(directory, `knowledge-workbench-${expected.version}-${platform}.json`), "utf8"));
    assertArtifacts(manifest);
    const acceptance = JSON.parse(await readFile(join(directory, `acceptance-${platform}.json`), "utf8"));
    const [os, architecture] = platform.split("-");
    assertInstalledApp(acceptance, manifest, { ...expected, platform: os, architecture });
    assert.equal(acceptance.installedFromArchive, true); assert.equal(manifest.nativeAppSmoke, true);
    const receipt = user.platforms[platform]; assert.equal(receipt.status, "passed");
    for (const key of ["nativeDialogVerified", "inputMethodVerified", "highDpiVerified", "shortcutsVerified", "upgradeVerified"]) assert.equal(receipt[key], true, `${platform}_${key}`);
    for (const artifact of manifest.artifacts) {
      const path = join(directory, artifact.file); assert.equal((await stat(path)).size, artifact.bytes);
      const hash = createHash("sha256"); for await (const chunk of createReadStream(path)) hash.update(chunk);
      assert.equal(hash.digest("hex"), artifact.sha256, "artifact_hash_mismatch");
    }
    assert(["ad-hoc", "developer-id", "unsigned", "authenticode"].includes(manifest.signing));
    if (manifest.platform === "darwin") assert.equal(manifest.signatureVerified, true);
  }
  return { schemaVersion: 1, status: "ready_for_review", ...expected, platforms, automaticPublish: false };
}
