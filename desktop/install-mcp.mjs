import { createHash, randomUUID } from "node:crypto";
import { readdir, readFile, readlink, lstat, mkdir, cp, rename, rm, writeFile, realpath } from "node:fs/promises";
import { join, basename, resolve } from "node:path";
import { runtimeDiagnosis } from "../scripts/runtime.mjs";

export async function treeHash(root) {
  root = await realpath(root);
  const hash = createHash("sha256");
  async function walk(path, relative = "") {
    for (const entry of (await readdir(path, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      const file = join(path, entry.name), name = `${relative}/${entry.name}`;
      if (entry.isSymbolicLink()) {
        hash.update(name); hash.update(await readlink(file));
        // PyInstaller macOS bundles contain internal symlinks; allow only targets
        // inside this runtime. cp preserves them, and the tree hash includes content.
        const target = await realpath(file);
        if (!target.startsWith(root + "/") && !target.startsWith(root + "\\")) throw Error("runtime_symlink_external");
        const info = await lstat(target); if (info.isFile()) hash.update(await readFile(target));
      } else if (entry.isDirectory()) await walk(file, name);
      else if (entry.isFile()) { hash.update(name); hash.update(await readFile(file)); }
      else throw Error("runtime_file_invalid");
    }
  }
  await walk(root); return hash.digest("hex");
}
export async function installMcp(source, installation) {
  const executable = process.platform === "win32" ? "knowledge-runtime.exe" : "knowledge-runtime";
  source = await realpath(source); installation = resolve(installation);
  if (basename(source) === "launcher") throw Error("runtime_source_rejected");
  const report = runtimeDiagnosis({ executable: join(source, executable), prefix: [] });
  if (!report.passed || !report.report.frozen || report.report.checks.mcp !== "ready") throw Error("runtime_installation_not_ready");
  const release = await treeHash(source), releases = join(installation, "runtimes"), destination = join(releases, release);
  await mkdir(releases, { recursive: true });
  try { await lstat(destination); if (await treeHash(destination) !== release) throw Error("runtime_installation_changed"); }
  catch (error) {
    if (error.code !== "ENOENT") throw error;
    const stage = join(releases, `stage-${randomUUID()}`);
    try { await cp(source, stage, { recursive: true, verbatimSymlinks: true }); if (await treeHash(stage) !== release) throw Error("runtime_copy_invalid"); await rename(stage, destination); }
    finally { await rm(stage, { recursive: true, force: true }); }
  }
  const stable = join(installation, "launcher");
  try { await lstat(stable); } catch (error) { if (error.code !== "ENOENT") throw error; const stage = join(installation, `launcher-${randomUUID()}`); try { await cp(source, stage, { recursive: true, verbatimSymlinks: true }); await rename(stage, stable); } finally { await rm(stage, { recursive: true, force: true }); } }
  const launcher = join(stable, executable);
  if ((await lstat(stable)).isSymbolicLink() || (await lstat(launcher)).isSymbolicLink() || !runtimeDiagnosis({ executable: launcher, prefix: [] }).passed) throw Error("mcp_bootstrap_invalid");
  // Replacing a tiny pointer is atomic; never overwrite the running runtime/launcher.
  const pointer = join(installation, `current-${randomUUID()}.json`);
  await writeFile(pointer, JSON.stringify({ schemaVersion: 1, release }), { mode: 0o600 });
  await rename(pointer, join(installation, "current.json"));
  return { command: launcher, prefix: ["--mcp-installed", "--installation", installation] };
}
