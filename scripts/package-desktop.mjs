import { packager } from "@electron/packager";
import { spawnSync } from "node:child_process";
import { readFile, writeFile, mkdir, rm, cp, symlink, stat } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { root, runtimeDiagnosis } from "./runtime.mjs";
import { sourceCommit } from "./alpha-contracts.mjs";
const platform = process.platform, arch = process.arch;
if (!((platform === "darwin" && ["arm64", "x64"].includes(arch)) || (platform === "win32" && arch === "x64") || (platform === "linux" && arch === "x64"))) throw Error("unsupported_native_platform");
const metadata = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const commit = sourceCommit(root), bundled = JSON.parse(await readFile(join(root, "desktop/dist/package.json"), "utf8"));
if (bundled.version !== metadata.version || bundled.sourceCommit !== commit) throw Error("desktop_resources_stale_rebuild_required");
const runtime = join(root, "desktop/dist/runtime-bundle", platform === "win32" ? "knowledge-runtime.exe" : "knowledge-runtime");
const diagnosis = runtimeDiagnosis({ executable: runtime, prefix: [] });
const aliases = { x86_64: "x64", amd64: "x64", aarch64: "arm64", arm64: "arm64" };
if (!diagnosis.passed || !diagnosis.report.frozen || diagnosis.report.platform !== platform || aliases[diagnosis.report.architecture.toLowerCase()] !== arch || diagnosis.report.checks.mcp !== "ready") throw Error("native_runtime_required");
const out = join(root, "verification/alpha"), name = "Knowledge Workbench";
await mkdir(out, { recursive: true });
// Keep this build independent of stale personal mirror/custom-version settings.
for (const key of Object.keys(process.env)) if (/^(ELECTRON_(MIRROR|CUSTOM_)|npm_config_electron_(mirror|custom)|NPM_CONFIG_ELECTRON_(MIRROR|CUSTOM_)|npm_package_config_electron_(mirror|custom))/.test(key)) delete process.env[key];
const paths = await packager({ dir: join(root, "desktop/dist"), out: join(out, "app"), name, appBundleId: "io.github.ykontheway.knowledge-workbench", appVersion: metadata.version, buildVersion: "28", platform, arch, electronVersion: "45.7.0", overwrite: true, asar: false, prune: false, win32metadata: { CompanyName: "Knowledge Workbench", FileDescription: "Knowledge 本机知识工作台", ProductName: name } });
const application = paths[0];
// Produce a distributable archive on its own OS. No cross-built Python binaries.
const stem = `knowledge-workbench-${metadata.version}-${platform}-${arch}`, files = [];
function run(command, args) { const value = spawnSync(command, args, { stdio: "inherit", shell: false, windowsHide: true }); if (value.status !== 0) throw Error("package_archive_failed"); }
if (platform === "darwin") {
  // Alpha uses a local ad-hoc signature. Verification is required, never inferred.
  run("codesign", ["--force", "--deep", "--sign", "-", join(application, `${name}.app`)]);
  run("codesign", ["--verify", "--deep", "--strict", join(application, `${name}.app`)]);
  const stage = join(out, "dmg-stage"); await rm(stage, { recursive: true, force: true }); await mkdir(stage);
  await cp(join(application, `${name}.app`), join(stage, `${name}.app`), { recursive: true, verbatimSymlinks: true }); await symlink("/Applications", join(stage, "Applications"));
  run("hdiutil", ["create", "-volname", name, "-srcfolder", stage, "-ov", "-format", "UDZO", join(out, `${stem}.dmg`)]); files.push(`${stem}.dmg`);
  run("ditto", ["-c", "-k", "--sequesterRsrc", "--keepParent", join(application, `${name}.app`), join(out, `${stem}.zip`)]); files.push(`${stem}.zip`);
  await rm(stage, { recursive: true, force: true });
} else {
  const python = process.env.KNOWLEDGE_PYTHON || (platform === "win32" ? "python" : "python3");
  run(python, ["-c", "import shutil,sys; shutil.make_archive(sys.argv[1], 'zip', sys.argv[2])", join(out, stem), application]); files.push(`${stem}.zip`);
}
const artifacts = [];
for (const file of files) { const hash = createHash("sha256"); for await (const chunk of createReadStream(join(out, file))) hash.update(chunk); artifacts.push({ file, bytes: (await stat(join(out, file))).size, sha256: hash.digest("hex") }); }
const manifest = { schemaVersion: 1, version: metadata.version, sourceCommit: commit, coreVersion: "0.1.0", electronVersion: "45.7.0", platform, architecture: arch, runtime: diagnosis.report, signing: platform === "darwin" ? "ad-hoc" : "unsigned", signatureVerified: platform === "darwin", notarized: false, nativeAppSmoke: false, realUserAcceptance: false, artifacts, createdAt: new Date().toISOString() };
await writeFile(join(out, `${stem}.json`), JSON.stringify(manifest, null, 2));
await writeFile(join(out, "application-path.json"), JSON.stringify({ application, platform, arch, manifest: `${stem}.json` }));
console.log(`已生成 ${platform}/${arch} Alpha 候选；发布前需完成应用自检和真实交互验收。`);
