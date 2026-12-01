import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { root } from "./runtime.mjs";

const base = new URL(process.argv[2]);
assert(["https:", "http:"].includes(base.protocol) && !base.username && !base.password);
if (!base.pathname.endsWith("/")) base.pathname += "/";
const files = new Set(["index.html", "replay.json", "favicon.svg"]), checked = [];
let index = "";
for (let attempt = 0; attempt < 12; attempt++) {
  const response = await fetch(new URL(`?verify=${Date.now()}`, base), { signal: AbortSignal.timeout(15000) });
  if (response.ok) { index = await response.text(); if (index.includes('<div id="root">')) break; }
  await new Promise(done => setTimeout(done, 2000));
}
assert(index.includes('<div id="root">'), "pages_entry_unavailable");
for (const match of index.matchAll(/(?:src|href)="(\.\/[^\"]+)"/g)) files.add(match[1].slice(2));
for (const file of files) {
  const url = new URL(file, base);
  assert(url.origin === base.origin && url.pathname.startsWith(base.pathname), "pages_asset_outside_subpath");
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  assert(response.ok, `pages_resource_unavailable:${file}`);
  const text = /\.(?:html|json|css|js)$/.test(file) ? await response.text() : null;
  if (file === "replay.json") { const replay = JSON.parse(text); assert.equal(replay.mode, "replay"); assert.equal(replay.resources.jobs.length, 3); }
  if (file.endsWith(".css") && text) {
    for (const match of text.matchAll(/url\(["']?(?:\.\/)?([^\)"']+\.woff2?)["']?\)/g)) {
      const font = new URL(match[1], url);
      assert(font.origin === base.origin && font.pathname.startsWith(base.pathname));
      const fontResponse = await fetch(font, { signal: AbortSignal.timeout(15000) });
      assert(fontResponse.ok, "pages_font_unavailable");
      await fontResponse.body?.cancel();
    }
  }
  if (!text) await response.body?.cancel();
  checked.push({ file, status: response.status });
}
for (const hash of ["#home", "#connection", "#replay/guide"]) {
  const response = await fetch(new URL(`?refresh=${Date.now()}${hash}`, base), { signal: AbortSignal.timeout(15000) });
  assert(response.ok && (await response.text()).includes('<div id="root">'), "pages_hash_refresh_failed");
}
const result = { passed: true, url: base.href, checks: ["匿名 HTTP 访问", "仓库子路径下的入口与资源", "公开回放资源", "hash 路由刷新"], files: checked, verifiedAt: new Date().toISOString(), scope: "HTTP 与资源检查；不替代浏览器渲染和交互验证" };
await mkdir(resolve(root, "verification"), { recursive: true });
await writeFile(resolve(root, "verification/d2-pages.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result));
