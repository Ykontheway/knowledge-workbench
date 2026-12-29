import { app, BrowserWindow, clipboard, dialog, ipcMain, protocol, session, Menu, shell } from "electron";
import { readFile, realpath, lstat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, resolve, join, extname, sep } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { ServiceHost } from "./service.mjs";
import { NativeFiles } from "./files.mjs";
import { RequestBridge, trustedFrame } from "./bridge.mjs";
import { installMcp } from "./install-mcp.mjs";
import { runtimeCommand } from "../scripts/runtime.mjs";
import { Maintenance } from "./maintenance.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
protocol.registerSchemesAsPrivileged([{ scheme: "knowledge", privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
const csp = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'";
export async function createDesktop({ data = app.getPath("userData"), command, show = true } = {}) {
  const assets = await realpath(join(root, "web/dist"));
  protocol.handle("knowledge", async request => {
    try {
      const url = new URL(request.url);
      if (url.host !== "app" || request.method !== "GET" || url.search || url.username || url.password) throw Error();
      const name = decodeURIComponent(url.pathname);
      if (!(/^\/assets\/[\w.-]+\.(js|css|woff2?)$/.test(name) || ["/index.html", "/favicon.svg", "/replay.json"].includes(name))) throw Error();
      const file = join(assets, name.slice(1));
      if ((await lstat(file)).isSymbolicLink() || !(await realpath(file)).startsWith(assets + sep)) throw Error();
      const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".woff2": "font/woff2", ".woff": "font/woff" };
      return new Response(await readFile(file), { headers: { "Content-Type": types[extname(file)], "Content-Security-Policy": csp, "Cache-Control": "no-store" } });
    } catch { return new Response("资源不可用", { status: 404 }); }
  });
  const bundle = join(root, "runtime-bundle"), runtime = existsSync(bundle) ? bundle : process.env.KNOWLEDGE_RUNTIME ? dirname(resolve(process.env.KNOWLEDGE_RUNTIME)) : bundle;
  let mcpConfig, installationError;
  command ??= existsSync(bundle) ? { executable: join(bundle, process.platform === "win32" ? "knowledge-runtime.exe" : "knowledge-runtime"), prefix: [] } : runtimeCommand();
  const host = new ServiceHost({ command, cwd: root, database: join(data, "libraries/workbench.db"), examples: join(root, "examples"), mcpConfig });
  const files = new NativeFiles(join(data, "recent-directories.json")), bridge = new RequestBridge(host);
  const metadata = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
  const maintenance = new Maintenance({ host, bridge, data, version: metadata.version, packaged: app.isPackaged });
  await maintenance.prepareUpgrade();
  if (!maintenance.startupError && existsSync(runtime)) try { mcpConfig = await installMcp(runtime, join(data, "mcp")); host.mcpConfig = mcpConfig; } catch { installationError = "stable_mcp_not_ready"; }
  const window = new BrowserWindow({ width: 1320, height: 900, minWidth: 820, minHeight: 600, show, title: "Knowledge · 桌面工作台", webPreferences: { preload: join(root, "desktop/preload.cjs"), nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true, spellcheck: false } });
  window.setMenuBarVisibility(false);
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(process.platform === "darwin" ? [{ label: "Knowledge", submenu: [{ role: "about" }, { type: "separator" }, { role: "quit" }] }] : []),
    { label: "编辑", submenu: [{ role: "undo" }, { role: "redo" }, { type: "separator" }, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }] },
    { label: "视图", submenu: [{ role: "zoomIn" }, { role: "zoomOut" }, { role: "resetZoom" }, { role: "togglefullscreen" }] },
  ]));
  window.webContents.setWindowOpenHandler(({ url }) => { if (url === "https://github.com/Ykontheway/knowledge-workbench/releases") void shell.openExternal(url); return { action: "deny" }; });
  window.webContents.on("will-navigate", event => event.preventDefault());
  window.webContents.on("will-attach-webview", event => event.preventDefault());
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => callback({ cancel: !details.url.startsWith("knowledge://app/") && !details.url.startsWith("blob:knowledge://app/") }));
  const authorized = event => { if (!trustedFrame(event, window)) throw Error("desktop_sender_rejected"); };
  const register = (name, handler) => ipcMain.handle(`knowledge:${name}`, async (event, ...args) => { authorized(event); try { return await handler(...args); } catch { throw Error("desktop_operation_unavailable"); } });
  register("request", value => bridge.request(value));
  ipcMain.on("knowledge:cancel", (event, id) => { if (trustedFrame(event, window)) bridge.cancel(id); });
  register("status", () => ({ ...host.status(), installationError, maintenanceError: maintenance.startupError, maintenanceBusy: maintenance.busy }));
  register("service", (action, enableImport) => {
    if (!["start", "stop", "retry"].includes(action) || typeof enableImport !== "boolean") throw Error();
    if (maintenance.busy || maintenance.startupError) throw Error();
    bridge.close(); return action === "stop" ? host.stop() : host.start(enableImport);
  });
  register("select", (kind, recentToken) => files.choose(dialog, window, kind, recentToken));
  register("recent", () => files.recent());
  register("file", token => files.bytes(token));
  register("drop", paths => files.register(paths));
  register("copy", async text => { if (typeof text !== "string" || Buffer.byteLength(text, "utf8") > 256 * 1024 || text.includes("\x00")) throw Error(); await clipboard.writeText(text); });
  register("version", () => maintenance.info());
  register("backup", () => maintenance.exportBackup(dialog, window));
  register("inspectBackup", () => maintenance.selectBackup(dialog, window));
  register("restoreBackup", token => maintenance.restoreBackup(token));
  register("diagnostics", () => maintenance.diagnostics(dialog, window));
  let exiting = false;
  app.on("before-quit", event => { if (exiting) return; event.preventDefault(); bridge.close(); void host.stop(true).finally(() => { exiting = true; app.quit(); }); });
  window.on("closed", () => app.quit());
  window.webContents.on("render-process-gone", () => app.quit());
  if (!maintenance.startupError) await host.start(false);
  await window.loadURL("knowledge://app/index.html#home");
  return { window, host, files, bridge, data, maintenance };
}
if (process.env.KNOWLEDGE_DESKTOP_TEST !== "1") {
  app.setName("Knowledge Workbench");
  if (!app.requestSingleInstanceLock()) app.quit();
  else {
    let active;
    app.on("second-instance", () => { if (active?.window && !active.window.isDestroyed()) { if (active.window.isMinimized()) active.window.restore(); active.window.focus(); } });
    app.whenReady().then(async () => {
      if (app.isPackaged && process.env.KNOWLEDGE_ALPHA_SMOKE === "1") {
        const data = await realpath(process.env.KNOWLEDGE_ALPHA_SMOKE_DATA || "");
        if (!data.startsWith(await realpath(tmpdir()) + sep)) throw Error();
        active = await createDesktop({ data });
        const { alphaSmoke } = await import("./alpha-smoke.mjs"); await alphaSmoke(active, data);
      } else active = await createDesktop();
    }).catch(() => { dialog.showErrorBox("Knowledge 启动失败", "请检查生产静态资源与运行时，参考 docs/desktop-workbench.md。"); app.quit(); });
  }
}
