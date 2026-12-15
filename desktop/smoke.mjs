// Electron's own application integration harness. No browser/CDP automation.
import { app, clipboard } from "electron";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
process.env.KNOWLEDGE_DESKTOP_TEST = "1";
const data = resolve(process.env.KNOWLEDGE_DESKTOP_TEST_DATA || "verification/desktop-smoke-data");
app.setPath("userData", data);
if (!app.requestSingleInstanceLock()) { console.log("DESKTOP_SECOND_INSTANCE_REJECTED"); app.quit(); }
else {
  console.log("DESKTOP_IMPORTING");
  const { createDesktop } = await import("./dist/desktop/main.mjs");
  console.log("DESKTOP_IMPORTED");
  void app.whenReady().then(async () => {
  console.log("DESKTOP_APP_READY");
  let desktop;
  const checks = [];
  const check = (name, condition) => { assert(condition, name); checks.push(name); };
  try {
    desktop = await createDesktop({ data, show: true }); const { window, host, files } = desktop;
    check("production_service_ready", host.state === "ready");
    const evaluate = script => window.webContents.executeJavaScript(script);
    check("production_protocol", window.webContents.getURL().startsWith("knowledge://app/index.html"));
    check("node_isolated", await evaluate("typeof require === 'undefined' && typeof process === 'undefined' && !!window.knowledgeDesktop"));
    check("context_isolation_sandbox", window.webContents.getLastWebPreferences().contextIsolation && window.webContents.getLastWebPreferences().sandbox && !window.webContents.getLastWebPreferences().nodeIntegration);
    const request = async (path, method = "GET", body, headers = {}) => {
      const value = await evaluate(`window.knowledgeDesktop.request(${JSON.stringify({ path, method, headers, id: randomUUID(), ...(body === undefined ? {} : { body }) })}${body !== undefined ? "" : ""})`);
      return { status: value.status, body: JSON.parse(new TextDecoder().decode(Uint8Array.from(Object.values(value.body)))) };
    };
    const status = await request("/__workbench/status"); check("renderer_reads_actual_connection", status.body.state === "ready");
    await evaluate("window.knowledgeDesktop.copyText('knowledge config clipboard')");
    await new Promise(done => setTimeout(done, 150));
    const clipboardValue = await clipboard.readText();
    if (clipboardValue !== "knowledge config clipboard") console.log("CLIPBOARD_DIAGNOSTIC", JSON.stringify(clipboardValue), Object.getOwnPropertyNames(clipboard));
    check("desktop_clipboard_copy", clipboardValue === "knowledge config clipboard");
    check("desktop_public_replay_asset", await evaluate("fetch('./replay.json').then(r=>r.json()).then(v=>v.mode==='replay')"));
    check("no_renderer_credentials", !JSON.stringify(status).includes(host.keys.read) && !JSON.stringify(status).includes(host.keys.write));
    check("http_fetch_blocked", await evaluate("fetch('http://127.0.0.1:8000/health').then(()=>false,()=>true)"));
    check("arbitrary_request_rejected", await evaluate(`window.knowledgeDesktop.request({path:'https://example.org',method:'GET',headers:{},id:crypto.randomUUID()}).then(()=>false,()=>true)`));
    await evaluate("window.knowledgeDesktop.service('stop',false)"); await evaluate("window.knowledgeDesktop.service('start',true)");
    check("renderer_service_controls", host.state === "ready" && host.importEnabled);
    const directory = join(data, "中文 目录"); await mkdir(directory, { recursive: true }); await writeFile(join(directory, "原文 说明.md"), "# Knowledge\n\nknowledge desktop 中文 路径验证。");
    const selected = await files.register([directory]), file = selected.files[0]; check("native_chinese_selection", file.name === "原文 说明.md");
    const bytes = await evaluate(`window.knowledgeDesktop.readFile(${JSON.stringify(file.token)})`); check("native_read_authorized", new TextDecoder().decode(Uint8Array.from(Object.values(bytes))).includes("中文"));
    const cap = (await request("/v1/workbench/imports/capabilities")).body;
    const imported = await evaluate(`(async()=>{const body=await window.knowledgeDesktop.readFile(${JSON.stringify(file.token)}); const value=await window.knowledgeDesktop.request({path:${JSON.stringify("/v1/workbench/imports/jobs?" + new URLSearchParams({ filename: file.name, policy: "version" }))},method:'POST',headers:{'content-type':'application/octet-stream','x-knowledge-intent':'single-file-import','x-knowledge-library':${JSON.stringify(cap.library.id)},'x-knowledge-request':crypto.randomUUID()},body,id:crypto.randomUUID()});return {status:value.status,body:JSON.parse(new TextDecoder().decode(value.body))}})()`);
    check("actual_chinese_import", imported.status === 200 && imported.body.status === "completed" && imported.body.filename === file.name);
    const search = await evaluate(`(async()=>{const value=await window.knowledgeDesktop.request({path:'/v1/workbench/search',method:'POST',headers:{'content-type':'application/json','x-knowledge-intent':'knowledge-search','x-knowledge-library':${JSON.stringify(cap.library.id)}},body:new TextEncoder().encode(JSON.stringify({query:'knowledge'})),id:crypto.randomUUID()});return {status:value.status,body:JSON.parse(new TextDecoder().decode(value.body))}})()`);
    check("actual_desktop_search", search.status === 200 && search.body.hits.length > 0);
    await evaluate("location.hash='#search?mode=live'");
    await new Promise(done => setTimeout(done, 1200));
    check("renderer_search_page_loaded", await evaluate("document.body.textContent.includes('检索')"));
    // Input events exercise React and the shared production IPC transport.
    const searched = await evaluate(`(async()=>{const input=document.querySelector('input'); if(!input)return false;Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'knowledge');input.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
    check("renderer_search_input", searched);
    await new Promise(done => setTimeout(done, 100));
    await evaluate("document.querySelector('form')?.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))");
    await new Promise(done => setTimeout(done, 1500));
    check("renderer_live_search_result", await evaluate("!!document.querySelector('[aria-label=\"检索结果\"]') && document.body.textContent.includes('查看完整证据')"));
    await mkdir(resolve("verification"), { recursive: true });
    await writeFile(resolve("verification/desktop-smoke.png"), (await window.webContents.capturePage()).toPNG());
    const config = (await request("/v1/workbench/tools/config")).body;
    check("stable_mcp_config_generated", config.clients[0].config.mcpServers.knowledge.args[0] === "--mcp-installed");
    await evaluate("location.hash='#tools?mode=live'"); await new Promise(done => setTimeout(done, 1500));
    check("renderer_stable_config_accepted", await evaluate("!!document.querySelector('[aria-label=\"Cursor 配置\"]') && document.body.textContent.includes('--mcp-installed')"));
    await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='复制Cursor 配置').click()"); await new Promise(done => setTimeout(done, 150));
    check("renderer_config_copied", (await clipboard.readText()).includes('"--mcp-installed"'));
    await writeFile(join(data, "client-config.json"), JSON.stringify(config.clients[0].config));
    await writeFile(join(data, "checks.json"), JSON.stringify({ checks, apiPort: host.apiPort, webPort: host.webPort, pid: host.child.pid, libraryId: cap.library.id, database: host.database }));
    console.log("DESKTOP_SMOKE_READY");
    // Windows GUI Electron does not reliably receive the launching shell's stdin.
    // Keep test control out of the production app and exercise normal app.quit.
    const stop = setInterval(() => { if (existsSync(join(data, "stop-ui"))) { clearInterval(stop); console.log("DESKTOP_STOP_REQUESTED"); app.quit(); } }, 100);
    stop.unref();
  } catch (error) { console.error("DESKTOP_SMOKE_FAILED", error.message); if (desktop) await desktop.host.stop(true); app.exit(1); }
  });
}
