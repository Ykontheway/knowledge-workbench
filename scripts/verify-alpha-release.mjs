// Read-only release gate. Never creates tags, releases or uploads by itself.
import { readFile, readdir } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import { join, basename } from "node:path";
import assert from "node:assert/strict";
import { root } from "./runtime.mjs";
const directory = join(root, "verification/alpha"), { version } = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
try {
  const names = await readdir(directory), platforms = ["darwin-arm64", "darwin-x64", "win32-x64"];
  const user = JSON.parse(await readFile(join(directory, "user-acceptance.json"), "utf8"));
  assert.equal(user.schemaVersion, 1); assert.equal(user.version, version); assert.equal(user.crossClientProvenanceReviewed, true); assert.equal(user.crossClientSameEvidenceConfirmed, true);
  for (const platform of platforms) {
    const file = `knowledge-workbench-${version}-${platform}.json`; assert(names.includes(file), `missing_${platform}`);
    const manifest = JSON.parse(await readFile(join(directory, file), "utf8")); assert.equal(manifest.version, version); assert.equal(manifest.coreVersion, "0.1.0"); assert.equal(`${manifest.platform}-${manifest.architecture}`, platform); assert.equal(manifest.nativeAppSmoke, true);
    const receipt = user.platforms[platform]; assert.equal(receipt.status, "passed");
    for (const key of ["nativeDialogVerified", "inputMethodVerified", "highDpiVerified", "shortcutsVerified", "upgradeVerified"]) assert.equal(receipt[key], true, `${platform}_${key}`);
    for (const artifact of manifest.artifacts) {
      assert.equal(basename(artifact.file), artifact.file); const hash = createHash("sha256"); for await (const chunk of createReadStream(join(directory, artifact.file))) hash.update(chunk); assert.equal(hash.digest("hex"), artifact.sha256);
    }
    assert(["ad-hoc", "developer-id", "unsigned", "authenticode"].includes(manifest.signing));
    if (manifest.platform === "darwin") assert.equal(manifest.signatureVerified, true);
  }
  console.log(JSON.stringify({ schemaVersion: 1, status: "ready_for_review", version, platforms, automaticPublish: false }));
} catch { console.error(JSON.stringify({ schemaVersion: 1, status: "blocked", error: "alpha_acceptance_or_artifacts_incomplete", automaticPublish: false })); process.exitCode = 1; }
