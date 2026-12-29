// Read-only release gate. Never creates tags, releases or uploads by itself.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { root } from "./runtime.mjs";
import { sourceCommit, verifyReleaseSet } from "./alpha-contracts.mjs";
const directory = join(root, "verification/alpha"), { version } = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
try {
  console.log(JSON.stringify(await verifyReleaseSet(directory, { version, sourceCommit: sourceCommit(root) })));
} catch { console.error(JSON.stringify({ schemaVersion: 1, status: "blocked", error: "alpha_acceptance_or_artifacts_incomplete", automaticPublish: false })); process.exitCode = 1; }
