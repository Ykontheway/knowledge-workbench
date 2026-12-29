import { spawn } from "node:child_process";
import { mkdtemp, readFile, writeFile, rm, cp, mkdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import { root } from "./runtime.mjs";
import { assertArtifacts, assertInstalledApp, sourceCommit } from "./alpha-contracts.mjs";
const out = join(root, "verification/alpha"), pointer = JSON.parse(await readFile(join(out, "application-path.json"), "utf8"));
const directory = await mkdtemp(join(tmpdir(), "knowledge-alpha-"));
const installed = join(directory, "installed"), data = join(directory, "data"); await mkdir(installed); await mkdir(data);
const manifestPath = join(out, pointer.manifest), initialManifest = JSON.parse(await readFile(manifestPath, "utf8"));
assertArtifacts(initialManifest);
const archive = initialManifest.artifacts.find(item => item.file.endsWith(".zip")); assert(archive, "install_archive_required");
const extractor = process.platform === "darwin" ? "ditto" : process.platform === "win32" ? join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe") : "unzip";
const extractionArgs = process.platform === "darwin" ? ["-x", "-k", join(out, archive.file), installed] : process.platform === "win32" ? ["-xf", join(out, archive.file), "-C", installed] : ["-q", join(out, archive.file), "-d", installed];
const extraction = spawnSync(extractor, extractionArgs, { windowsHide: true, stdio: "inherit" }); assert.equal(extraction.status, 0, "install_archive_extraction");
const executable = process.platform === "darwin" ? join(installed, "Knowledge Workbench.app/Contents/MacOS/Knowledge Workbench") : join(installed, process.platform === "win32" ? "Knowledge Workbench.exe" : "Knowledge Workbench");
const env = { ...process.env, KNOWLEDGE_ALPHA_SMOKE: "1", KNOWLEDGE_ALPHA_SMOKE_DATA: data };
// Leave no usable system Python / Node requirement to the application.
for (const key of Object.keys(env)) if (["KNOWLEDGE_PYTHON", "KNOWLEDGE_RUNTIME", "PYTHONPATH", "VIRTUAL_ENV"].includes(key)) delete env[key];
try {
  const args = process.env.KNOWLEDGE_ELECTRON_TEST_NO_SANDBOX === "1" ? ["--no-sandbox"] : [];
  await new Promise((resolve, reject) => {
    const child = spawn(executable, args, { env, stdio: ["ignore", "ignore", "pipe"], windowsHide: true }); let errors = "";
    const timer = setTimeout(() => { child.kill(); reject(Error("packaged_application_timeout")); }, 240_000);
    child.stderr.on("data", data => { errors = (errors + data).slice(-2000); });
    child.once("error", error => { clearTimeout(timer); reject(error); }); child.once("exit", code => { clearTimeout(timer); code === 0 ? resolve() : reject(Error(`packaged_application_failed ${code}: ${errors}`)); });
  });
  const acceptance = JSON.parse(await readFile(join(data, "acceptance.json"), "utf8"));
  const { version } = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
  assertInstalledApp(acceptance, initialManifest, { version, platform: pointer.platform, architecture: pointer.arch, sourceCommit: sourceCommit(root) });
  acceptance.installedFromArchive = true;
  await writeFile(join(out, `acceptance-${pointer.platform}-${pointer.arch}.json`), JSON.stringify(acceptance, null, 2)); if (acceptance.screenshotCaptured) await cp(join(data, "desktop-alpha.png"), join(out, `desktop-${pointer.platform}-${pointer.arch}.png`));
  const manifest = JSON.parse(await readFile(join(out, pointer.manifest), "utf8")); manifest.nativeAppSmoke = true; manifest.smokeChecks = acceptance.checks; await writeFile(join(out, pointer.manifest), JSON.stringify(manifest, null, 2));
  console.log(JSON.stringify(acceptance));
} finally { await rm(directory, { recursive: true, force: true }); }
