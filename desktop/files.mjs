import { randomUUID } from "node:crypto";
import { open, lstat, readdir, readFile, writeFile, mkdir, realpath } from "node:fs/promises";
import { constants } from "node:fs";
import { basename, dirname, join } from "node:path";
const validName = name => typeof name === "string" && Buffer.byteLength(name, "utf8") <= 240 && name === name.trim() && !/[<>:"\/\\|?*\x00-\x1f\x7f\p{Cf}]/u.test(name) && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name.split(".")[0]) && /\.(md|markdown|txt)$/i.test(name);
export class NativeFiles {
  grants = new Map(); recentTokens = new Map(); pending = false;
  constructor(settings) { this.settings = settings; }
  async recent() {
    let paths = []; try { const data = JSON.parse(await readFile(this.settings, "utf8")); if (Array.isArray(data)) paths = data.filter(p => typeof p === "string").slice(0, 5); } catch { /* No saved selections. */ }
    this.recentTokens.clear();
    return paths.map(path => { const token = randomUUID(); this.recentTokens.set(token, path); return { token, name: basename(path) }; });
  }
  async remember(path) {
    let previous = []; try { previous = JSON.parse(await readFile(this.settings, "utf8")); } catch { /* Empty history. */ }
    if (!Array.isArray(previous)) previous = [];
    await mkdir(dirname(this.settings), { recursive: true });
    await writeFile(this.settings, JSON.stringify([path, ...previous.filter(p => typeof p === "string" && p !== path)].slice(0, 5)), { mode: 0o600 });
  }
  async choose(dialog, window, kind, recentToken) {
    if (this.pending || !["files", "directory", "recent"].includes(kind)) throw Error("selection_unavailable");
    this.pending = true;
    try {
      if (kind === "recent") {
        const path = this.recentTokens.get(recentToken); if (!path) throw Error("recent_unknown");
        // A recent directory is offered again in a native dialog; it never grants a
        // newly added file implicitly, and the user can cancel without changing state.
        const result = await dialog.showOpenDialog(window, { defaultPath: path, properties: ["openDirectory"] });
        if (result.canceled || !result.filePaths.length) return { canceled: true, files: [], skipped: 0 };
        return this.register(result.filePaths);
      }
      const result = await dialog.showOpenDialog(window, { properties: kind === "directory" ? ["openDirectory"] : ["openFile", "multiSelections"], filters: [{ name: "Markdown / UTF-8 文本", extensions: ["md", "markdown", "txt"] }] });
      if (result.canceled || !result.filePaths.length) return { canceled: true, files: [], skipped: 0 };
      return this.register(result.filePaths);
    } finally { this.pending = false; }
  }
  async register(paths) {
    if (!Array.isArray(paths) || paths.length > 100 || paths.some(p => typeof p !== "string" || p.length > 4096)) throw Error("selection_rejected");
    const candidates = []; let skipped = 0, recent;
    for (const path of paths) {
      const info = await lstat(path); if (info.isSymbolicLink()) { skipped++; continue; }
      if (info.isDirectory()) {
        recent = path;
        const entries = await readdir(path, { withFileTypes: true });
        if (entries.length > 1000) throw Error("directory_too_large");
        for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
          if (entry.isFile() && validName(entry.name)) candidates.push(join(path, entry.name)); else skipped++;
          if (candidates.length > 100) throw Error("selection_too_large");
        }
      } else if (info.isFile()) { candidates.push(path); recent ??= dirname(path); } else skipped++;
    }
    const files = [], grants = new Map(), names = new Set();
    for (const path of candidates) {
      const info = await lstat(path), name = basename(path).normalize("NFC");
      if (!info.isFile() || info.isSymbolicLink() || !validName(name) || info.size < 1 || info.size > 1024 * 1024 || names.has(name)) { skipped++; continue; }
      const canonical = await realpath(path), token = randomUUID(); names.add(name);
      grants.set(token, { path: canonical, size: info.size, mtime: info.mtimeMs, ino: info.ino, dev: info.dev }); files.push({ token, name, size: info.size });
    }
    if (files.length && recent) await this.remember(await realpath(recent));
    this.grants = grants;
    return { canceled: false, files, skipped };
  }
  async bytes(token) {
    const grant = this.grants.get(token); if (!grant) throw Error("file_not_authorized");
    const info = await lstat(grant.path);
    if (info.isSymbolicLink() || !info.isFile()) throw Error("file_changed");
    const handle = await open(grant.path, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
    try {
      const current = await handle.stat();
      if (!current.isFile() || current.size !== grant.size || current.mtimeMs !== grant.mtime || current.ino !== grant.ino || current.dev !== grant.dev || await realpath(grant.path) !== grant.path) throw Error("file_changed");
      // Bounded read even if another process grows the file after stat.
      const buffer = Buffer.alloc(grant.size + 1); const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
      const after = await handle.stat();
      if (bytesRead !== grant.size || after.size !== current.size || after.mtimeMs !== current.mtimeMs) throw Error("file_changed");
      return new Uint8Array(buffer.subarray(0, bytesRead));
    } finally { await handle.close(); }
  }
}
