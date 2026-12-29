// Runs inside the packaged application's Electron, with its bundled Python.
import { app } from "electron";
import { writeFile, mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
export async function alphaSmoke(desktop, directory) {
  const checks = [], { window, host, maintenance } = desktop;
  const check = (name, value) => { assert(value, name); checks.push(name); };
  const evaluate = script => window.webContents.executeJavaScript(script);
  try {
    const info = await evaluate("window.knowledgeDesktop.version()");
    const metadata = JSON.parse(await readFile(join(app.getAppPath(), "package.json"), "utf8"));
    check("packaged_electron", app.isPackaged); check("frozen_native_python", info.runtime.frozen); check("fts5_ready", info.runtime.checks.fts5 === "ready"); check("production_service_ready", host.state === "ready");
    await evaluate("window.knowledgeDesktop.service('stop',false)"); await evaluate("window.knowledgeDesktop.service('start',true)");
    const call = async (path, method = "GET", body, headers = {}) => {
      const result = await evaluate(`(async()=>{const v=${JSON.stringify({ path, method, headers, id: randomUUID() })};${body ? `v.body=new TextEncoder().encode(${JSON.stringify(body)});` : ""}const r=await window.knowledgeDesktop.request(v);return {status:r.status,body:JSON.parse(new TextDecoder().decode(r.body))}})()`);
      assert.equal(result.status, 200); return result.body;
    };
    const capability = await call("/v1/workbench/imports/capabilities");
    const imported = await call("/v1/workbench/imports/jobs?filename=%E4%B8%AD%E6%96%87%20Alpha.md&policy=version", "POST", "# Knowledge\r\n\r\nknowledge alphapackage 中文检索\r\n", { "content-type": "application/octet-stream", "x-knowledge-intent": "single-file-import", "x-knowledge-library": capability.library.id, "x-knowledge-request": randomUUID() });
    check("packaged_chinese_import", imported.status === "completed");
    const search = await call("/v1/workbench/search", "POST", JSON.stringify({ query: "alphapackage" }), { "content-type": "application/json", "x-knowledge-intent": "knowledge-search", "x-knowledge-library": capability.library.id });
    check("packaged_actual_search", search.hits.length > 0);
    const hit = search.hits[0];
    const evidence = await call(`/v1/workbench/evidence/${hit.unitId}?${new URLSearchParams({ document_id: hit.documentId, checksum: hit.checksum, library_id: capability.library.id })}`);
    check("packaged_complete_evidence", evidence.evidence.text.includes("alphapackage"));
    const document = await call(`/v1/workbench/documents/${hit.documentId}?${new URLSearchParams({ checksum: hit.checksum, library_id: capability.library.id })}`);
    check("packaged_document_version", document.document.checksum === hit.checksum);
    const context = await call("/v1/workbench/context", "POST", JSON.stringify({ query: "alphapackage", maxChars: 4000, maxUnits: 3 }), { "content-type": "application/json", "x-knowledge-intent": "knowledge-context", "x-knowledge-library": capability.library.id });
    check("packaged_cited_context", context.anchors.some(anchor => anchor.unitId === hit.unitId));
    const taskId = randomUUID(), task = await call(`/v1/workbench/tasks/${taskId}?revision=0`, "POST", JSON.stringify({ title: "Alpha 任务", state: "doing", body: "knowledge taskalpha 继续交接" }), { "content-type": "application/json", "x-knowledge-intent": "task-save", "x-knowledge-library": capability.library.id });
    check("packaged_persistent_task", task.indexStatus === "indexed" && task.revision === 1);
    const config = await call("/v1/workbench/tools/config");
    check("packaged_stable_mcp_config", config.clients[0].config.mcpServers.knowledge.args[0] === "--mcp-installed");
    await evaluate("location.hash='#search?mode=live'"); await new Promise(done => setTimeout(done, 1500));
    check("packaged_renderer_search", await evaluate("!!document.querySelector('input[aria-label=\"查询关键词\"]')"));
    const file = join(directory, "backup.knwb"), diagnostics = join(directory, "diagnostics.json");
    await maintenance.exportBackup({ showSaveDialog: async () => ({ canceled: false, filePath: file }) }, window);
    const candidate = await maintenance.selectBackup({ showOpenDialog: async () => ({ canceled: false, filePaths: [file] }) }, window);
    check("packaged_backup_inspection", candidate.report.counts.documents > 0);
    await maintenance.restoreBackup(candidate.token); check("packaged_restore_service_resumed", host.state === "ready");
    const restoredTask = await call(`/v1/workbench/tasks/${taskId}`); check("packaged_restore_preserves_task_revision", restoredTask.revision === task.revision && restoredTask.document.checksum === task.document.checksum);
    const restored = await call("/v1/workbench/search", "POST", JSON.stringify({ query: "alphapackage" }), { "content-type": "application/json", "x-knowledge-intent": "knowledge-search", "x-knowledge-library": capability.library.id });
    check("packaged_restore_preserves_evidence", restored.hits[0].checksum === search.hits[0].checksum && restored.hits[0].unitId === search.hits[0].unitId);
    await maintenance.diagnostics({ showSaveDialog: async () => ({ canceled: false, filePath: diagnostics }) }, window);
    const report = await readFile(diagnostics, "utf8"); check("packaged_diagnostics_without_credentials", !report.includes(host.keys.read) && !report.includes(host.database) && !report.includes("alphapackage"));
    await evaluate("location.hash='#connection'"); await new Promise(done => setTimeout(done, 800));
    check("packaged_maintenance_ui", await evaluate("!!document.querySelector('[aria-label=\"版本、备份与诊断\"]')"));
    await evaluate("location.hash='#search?mode=sample'"); await new Promise(done => setTimeout(done, 700));
    await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='查看预置检索结果').click()"); await new Promise(done => setTimeout(done, 500));
    check("packaged_sample_search_ui", await evaluate("!!document.querySelector('[aria-label=\"检索结果\"]') && document.body.textContent.includes('查看完整证据')"));
    await host.stop(); check("packaged_service_stop", host.state === "stopped"); await host.start(false); check("packaged_service_restart", host.state === "ready");
    await mkdir(directory, { recursive: true });
    let screenshotCaptured = false;
    try { await writeFile(join(directory, "desktop-alpha.png"), (await window.webContents.capturePage()).toPNG()); screenshotCaptured = true; } catch { /* Locked / headless Macs have no display surface. Keep functional evidence separate. */ }
    await writeFile(join(directory, "acceptance.json"), JSON.stringify({ schemaVersion: 1, status: "passed", version: info.version, sourceCommit: metadata.sourceCommit, platform: process.platform, architecture: process.arch, checks, screenshotCaptured, clientVerified: false, nativeDialogVerified: false, inputMethodVerified: false, checkedAt: new Date().toISOString() }, null, 2));
    app.quit();
  } catch (error) { console.error("ALPHA_SMOKE_FAILED", error.message); await host.stop(true); app.exit(1); }
}
