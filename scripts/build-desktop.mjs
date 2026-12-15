import { build } from "esbuild";
import { mkdir, cp, rm, writeFile, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { root } from "./runtime.mjs";
const target = resolve(root, "desktop/dist");
await mkdir(target, { recursive: true });
await build({ entryPoints: [resolve(root, "desktop/gateway.ts")], outfile: resolve(root, "desktop/gateway.js"), bundle: true, platform: "node", format: "esm", target: "node22", logLevel: "warning" });
await rm(target, { recursive: true, force: true }); await mkdir(target, { recursive: true });
for (const file of ["main.mjs", "preload.cjs", "bridge.mjs", "service.mjs", "files.mjs", "install-mcp.mjs", "maintenance.mjs", "alpha-smoke.mjs", "gateway.js"]) await cp(resolve(root, "desktop", file), resolve(target, "desktop", file));
for (const file of ["runtime.mjs", "processes.mjs"]) await cp(resolve(root, "scripts", file), resolve(target, "scripts", file));
await cp(resolve(root, "web/dist"), resolve(target, "web/dist"), { recursive: true });
await cp(resolve(root, "examples"), resolve(target, "examples"), { recursive: true });
for (const file of ["LICENSE", "NOTICE"]) await cp(resolve(root, file), resolve(target, file));
// Standalone resource folder; no Vite, node_modules, database or credentials included.
await cp(resolve(root, "runtime"), resolve(target, "runtime"), { recursive: true, filter: path => !path.includes("__pycache__") && !path.endsWith(".pyc") && !path.includes("/test_") });
const { version } = JSON.parse(await readFile(resolve(root, "package.json"), "utf8"));
await writeFile(resolve(target, "package.json"), JSON.stringify({ name: "knowledge-workbench-desktop", version, private: true, type: "module", main: "desktop/main.mjs" }, null, 2));
if (process.argv.includes("--with-runtime")) await cp(resolve(root, ".runtime/dist/knowledge-runtime"), resolve(target, "runtime-bundle"), { recursive: true });
console.log("桌面生产资源已准备：desktop/dist；--with-runtime 可带入当前平台冻结运行时。");
