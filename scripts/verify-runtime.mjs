import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, writeFile, readFile, realpath, rm } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { OwnedProcesses } from "./processes.mjs";
import { root, runtimeCommand, runtimeDiagnosis } from "./runtime.mjs";

// 统一真实路径，兼容 macOS /var 符号链接和 Windows 临时目录短文件名。
const temporary = await realpath(await mkdtemp(resolve(tmpdir(), "knowledge-d13-")));
const processes = new OwnedProcesses();
const originalPath = process.env.PATH;
if (process.env.KNOWLEDGE_RUNTIME) process.env.PATH = resolve(temporary, "no-system-python");
const sleep = ms => new Promise(done => setTimeout(done, ms));
async function freePort() {
  const server = createServer();
  await new Promise((done, fail) => { server.once("error", fail); server.listen(0, "127.0.0.1", done); });
  const port = server.address().port;
  await new Promise(done => server.close(done));
  return port;
}
async function closed(port) {
  try { const response = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(500) }); await response.body?.cancel(); return false; }
  catch { return true; }
}
async function ready(url, child) {
  for (let i = 0; i < 140; i++) {
    assert(child.exitCode === null && child.signalCode === null, "launcher_exited_before_ready");
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1000) });
      if (response.ok) { const value = await response.json(); if (value.state === "ready") return value; }
      else await response.body?.cancel();
    } catch { /* 等待本次启动的服务与前端。 */ }
    await sleep(200);
  }
  throw new Error("launcher_readiness_timeout");
}
async function requestStop(child) {
  const exited = new Promise(done => child.once("exit", done));
  child.stdin.write("stop\n");
  let timeout;
  try { await Promise.race([exited, new Promise((_, fail) => { timeout = setTimeout(() => fail(new Error("launcher_cleanup_timeout")), 12000); })]); }
  finally { clearTimeout(timeout); }
  assert.equal(child.exitCode, 0, "launcher_nonzero_exit");
  processes.children.delete(child);
}
try {
  const command = runtimeCommand(), diagnostic = runtimeDiagnosis(command);
  assert(diagnostic.passed, "runtime_diagnosis_failed");
  assert.equal(diagnostic.report.checks.fts5, "ready");
  if (process.env.KNOWLEDGE_RUNTIME) assert.equal(diagnostic.report.frozen, true, "runtime_not_frozen");
  const source = resolve(temporary, "中文 样例"), database = resolve(temporary, "中文 资料库.db");
  await mkdir(source);
  await writeFile(resolve(source, "任务 说明.md"), "# Knowledge\n\nknowledge runtime platform verification 中文🧪内容。" + " 中文🧪".repeat(400) + "\n");
  const imported = spawnSync(command.executable, [...command.prefix, "--import-source", source, "--database", database], { cwd: root, encoding: "utf8", timeout: 30000 });
  assert.equal(imported.status, 0, "runtime_import_failed");
  assert.equal(JSON.parse(imported.stdout).imported, 1);
  const apiPort = await freePort(), webPort = await freePort();
  const args = [resolve(root, "scripts/dev-local.mjs"), "--database", database, "--api-port", String(apiPort), "--web-port", String(webPort), "--enable-import"];
  const launcher = processes.spawn(process.execPath, args, { cwd: root, env: process.env, stdio: ["pipe", "ignore", "inherit"] });
  launcher.once("error", () => {});
  const url = `http://127.0.0.1:${webPort}/__workbench/status`;
  const status = await ready(url, launcher);
  assert.equal(status.capabilities.managementRead, "available");
  assert.equal(status.capabilities.lexicalContext, "available");
  assert.equal(status.runtime.checks.fts5, "ready");
  assert.equal(status.runtime.frozen, !!process.env.KNOWLEDGE_RUNTIME);
  assert(!/Bearer|KNOWLEDGE_API_KEY/.test(JSON.stringify(status)), "diagnostic_credential_leak");
  const before = createHash("sha256").update(await readFile(database)).digest("hex");
  const searchUrl = `http://127.0.0.1:${webPort}/v1/workbench/search`;
  const libraryUrl = `http://127.0.0.1:${webPort}/v1/workbench/library`;
  const sourcesResponse = await fetch(`${libraryUrl}/sources?limit=1&offset=0`);
  assert.equal(sourcesResponse.status, 200, "library_sources_unavailable");
  const sources = await sourcesResponse.json();
  assert.equal(sources.total, 1); assert.equal(await realpath(sources.library.databasePath), await realpath(database));
  assert.equal(sources.library.mode, "live"); assert.equal(sources.items[0].versionCount, 1);
  const searchHeaders = { origin: `http://127.0.0.1:${webPort}`, "content-type": "application/json", "x-knowledge-intent": "knowledge-search", "x-knowledge-library": sources.library.id };
  const searchResponse = await fetch(searchUrl, { method: "POST", headers: searchHeaders, body: JSON.stringify({ query: "knowledge" }) });
  assert.equal(searchResponse.status, 200, "workbench_search_unavailable");
  const searched = await searchResponse.json();
  assert.equal(searched.mode, "lexical"); assert.equal(searched.scope, "active"); assert.equal(searched.library.id, sources.library.id);
  assert(searched.hits.length > 0 && searched.hits.every(hit => hit.status === "active" && hit.sourceId === sources.items[0].id && hit.excerpt.includes("knowledge")));
  const contextUrl = `http://127.0.0.1:${webPort}/v1/workbench/context`;
  const contextHeaders = { ...searchHeaders, "x-knowledge-intent": "knowledge-context" };
  const contextBody = { query: "knowledge", maxChars: 16000, maxUnits: 5 };
  const contextResponse = await fetch(contextUrl, { method: "POST", headers: contextHeaders, body: JSON.stringify(contextBody) });
  assert.equal(contextResponse.status, 200, "D11_context_unavailable");
  const context = await contextResponse.json();
  assert.equal(context.library.id, sources.library.id); assert.equal(context.scope, "active");
  assert(context.packet.blocks.length > 0 && context.packet.blocks[0].citation.quote.includes("中文🧪"));
  assert.equal(context.packet.used_chars, Array.from(context.packet.context_text).length);
  assert.equal(context.anchors[0].contentHash, createHash("sha256").update(context.packet.blocks[0].citation.quote).digest("hex"));
  const zeroContext = await (await fetch(contextUrl, { method: "POST", headers: contextHeaders, body: JSON.stringify({ ...contextBody, maxChars: 0 }) })).json();
  assert.equal(zeroContext.packet.context_text, ""); assert(zeroContext.packet.skipped.some(s => s.reason === "budget"));
  assert.equal((await fetch(contextUrl, { method: "POST", headers: contextHeaders, body: JSON.stringify({ ...contextBody, max_tokens: 1 }) })).status, 400);
  assert.equal((await fetch(contextUrl, { method: "POST", headers: { ...contextHeaders, "x-knowledge-library": "b".repeat(64) }, body: JSON.stringify(contextBody) })).status, 409);
  const selected = searched.hits[0];
  const evidenceUrl = `http://127.0.0.1:${webPort}/v1/workbench/evidence/${selected.unitId}?${new URLSearchParams({ document_id: selected.documentId, checksum: selected.checksum, library_id: sources.library.id })}`;
  const evidenceResponse = await fetch(evidenceUrl);
  assert.equal(evidenceResponse.status, 200, "workbench_evidence_unavailable");
  const full = await evidenceResponse.json();
  assert.equal(full.library.id, sources.library.id); assert.equal(full.document.id, selected.documentId);
  assert.equal(full.evidence.unit_id, selected.unitId); assert.equal(full.evidence.document_checksum, selected.checksum);
  assert.equal(full.evidence.source_id, selected.sourceId); assert(full.evidence.revision_ids.length > 0);
  assert(Array.from(full.evidence.text).length > 1200 && full.evidence.text.includes("中文🧪"));
  assert.equal(Array.from(full.evidence.text).slice(0, 1200).join(""), selected.excerpt);
  assert.equal(full.evidence.end_char - full.evidence.start_char, Array.from(full.evidence.text).length);
  assert.equal(createHash("sha256").update(full.evidence.text).digest("hex"), full.evidence.content_hash);
  assert.equal((await fetch(evidenceUrl.replace(selected.checksum, "0".repeat(64)))).status, 409);
  assert.equal((await fetch(evidenceUrl.replace(sources.library.id, "b".repeat(64)))).status, 409);
  assert.equal((await fetch(evidenceUrl + "&database=other.db")).status, 400);
  assert.equal((await fetch(evidenceUrl, { method: "POST" })).status, 405);
  const documentUrl = `http://127.0.0.1:${webPort}/v1/workbench/documents/${selected.documentId}?${new URLSearchParams({ checksum: selected.checksum, library_id: sources.library.id })}`;
  const documentResponse = await fetch(documentUrl); assert.equal(documentResponse.status, 200, "workbench_document_unavailable");
  const document = await documentResponse.json();
  assert.equal(document.document.id, selected.documentId); assert.equal(document.source.id, selected.sourceId);
  assert.equal(document.content.status, "ready"); assert.equal(document.content.charCount, Array.from(document.content.text).length);
  assert.equal(createHash("sha256").update(document.content.text).digest("hex"), selected.checksum);
  assert(document.content.text.startsWith("# Knowledge\n") && document.content.text.includes("中文🧪"));
  assert.equal((await fetch(documentUrl.replace(selected.checksum, "0".repeat(64)))).status, 409);
  assert.equal((await fetch(documentUrl + "&database=other.db")).status, 400);
  const historyUrl = `http://127.0.0.1:${webPort}/v1/workbench/history/${selected.documentId}?${new URLSearchParams({ checksum: selected.checksum, library_id: sources.library.id, resource: "versions", limit: "10", offset: "0" })}`;
  const versionResponse = await fetch(historyUrl); assert.equal(versionResponse.status, 200);
  const versionHistory = await versionResponse.json(); assert.equal(versionHistory.headDocumentId, selected.documentId); assert.equal(versionHistory.relation, "current"); assert.equal(versionHistory.total, 1);
  const unitHistory = await (await fetch(historyUrl.replace("resource=versions", "resource=units"))).json();
  assert(unitHistory.items.some(unit => unit.unitId === selected.unitId && unit.status === "active"));
  const lineageHistory = await (await fetch(historyUrl.replace("resource=versions", "resource=lineage") + `&lineage_id=${full.evidence.lineage_id}`)).json();
  assert.equal(lineageHistory.items[0].unitId, selected.unitId);
  assert.equal((await fetch(historyUrl.replace(sources.library.id, "b".repeat(64)))).status, 409);
  assert.equal((await fetch(historyUrl + "&database=private")).status, 400);
  assert.equal((await fetch(historyUrl, { method: "POST" })).status, 405);
  const emptySearch = await fetch(searchUrl, { method: "POST", headers: searchHeaders, body: JSON.stringify({ query: "d6nohitword883" }) });
  assert.equal(emptySearch.status, 200); assert.deepEqual((await emptySearch.json()).hits, []);
  assert.equal((await fetch(searchUrl, { method: "POST", headers: searchHeaders, body: JSON.stringify({ query: "knowledge", include_stale: true }) })).status, 400);
  assert.equal((await fetch(searchUrl, { method: "POST", headers: { ...searchHeaders, "x-knowledge-library": "b".repeat(64) }, body: JSON.stringify({ query: "knowledge" }) })).status, 409);
  const documents = await (await fetch(`${libraryUrl}/documents?limit=1&offset=0&source_id=${sources.items[0].id}`)).json();
  assert.equal(documents.total, 1); assert.equal(documents.items[0].sourceId, sources.items[0].id);
  assert.equal(documents.library.id, sources.library.id); assert(documents.items[0].unitCount > 0);
  assert(!/Bearer|KNOWLEDGE_API_KEY/.test(JSON.stringify(sources)), "library_credential_leak");
  assert.equal((await fetch(`${libraryUrl}/sources`, { method: "POST" })).status, 405);
  assert.equal((await fetch(`${libraryUrl}/sources?database=other.db`)).status, 400);
  assert.equal((await fetch(`${libraryUrl}/sources`, { headers: { origin: "https://example.com" } })).status, 403);
  assert.equal(createHash("sha256").update(await readFile(database)).digest("hex"), before, "library_read_modified_database");
  const importUrl = `http://127.0.0.1:${webPort}/v1/workbench/imports`, importOrigin = `http://127.0.0.1:${webPort}`;
  const capabilities = await (await fetch(`${importUrl}/capabilities`, { headers: { origin: importOrigin } })).json();
  assert.equal(capabilities.enabled, true); assert.equal(capabilities.library.id, sources.library.id);
  const filename = "上传 中文 空格.md", upload = Buffer.from("# 上传资料\n\nknowledge 上传验证 D6。\n");
  const importHeaders = { origin: importOrigin, "content-type": "application/octet-stream", "x-knowledge-intent": "single-file-import", "x-knowledge-library": sources.library.id };
  const uploadResponse = await fetch(`${importUrl}?${new URLSearchParams({ filename })}`, { method: "POST", headers: importHeaders, body: upload });
  assert.equal(uploadResponse.status, 200, "single_file_import_failed"); const importedFile = await uploadResponse.json();
  assert(importedFile.document.created && importedFile.document.unitCount > 0);
  const importedDocs = await (await fetch(`${libraryUrl}/documents?source_id=${importedFile.document.sourceId}`)).json();
  assert.equal(importedDocs.items[0].id, importedFile.document.id); assert.equal(importedDocs.library.documentCount, 2);
  assert.equal((await fetch(`${importUrl}?filename=x.pdf`, { method: "POST", headers: importHeaders, body: upload })).status, 400);
  assert.equal((await fetch(`${importUrl}?filename=x.txt`, { method: "POST", headers: { ...importHeaders, origin: "https://example.com" }, body: upload })).status, 403);
  const uploadedHistoryUrl = `http://127.0.0.1:${webPort}/v1/workbench/history/${importedFile.document.id}?${new URLSearchParams({ checksum: importedFile.document.checksum, library_id: sources.library.id, resource: "versions", limit: "1", offset: "0" })}`;
  const changedUpload = Buffer.from("# 上传资料\n\nknowledge 更新版本 D9。\n");
  const changedVersion = await (await fetch(`${importUrl}?${new URLSearchParams({ filename })}`, { method: "POST", headers: importHeaders, body: changedUpload })).json();
  const afterUpdate = await (await fetch(uploadedHistoryUrl)).json(); assert.equal(afterUpdate.relation, "historical"); assert.equal(afterUpdate.headDocumentId, changedVersion.document.id); assert.equal(afterUpdate.total, 2);
  const diffUrl = `http://127.0.0.1:${webPort}/v1/workbench/diff/${changedVersion.document.id}?${new URLSearchParams({ old_document_id: importedFile.document.id, old_checksum: importedFile.document.checksum, new_checksum: changedVersion.document.checksum, library_id: sources.library.id, limit: "10", offset: "0" })}`;
  const diffResponse = await fetch(diffUrl); assert.equal(diffResponse.status, 200, "workbench_diff_unavailable");
  const changedDiff = await diffResponse.json(); assert.equal(changedDiff.oldDocument.id, importedFile.document.id); assert.equal(changedDiff.newDocument.id, changedVersion.document.id);
  assert.equal(changedDiff.counts.modified, 1); assert.equal(changedDiff.items[0].kind, "modified");
  assert.equal(changedDiff.items[0].old.text, upload.toString("utf8")); assert.equal(changedDiff.items[0].new.text, changedUpload.toString("utf8"));
  assert.equal(createHash("sha256").update(changedDiff.items[0].new.text).digest("hex"), changedDiff.items[0].new.contentHash);
  assert.equal((await fetch(diffUrl.replace(changedVersion.document.checksum, "0".repeat(64)))).status, 409);
  assert.equal((await fetch(diffUrl.replace(sources.library.id, "b".repeat(64)))).status, 409);
  assert.equal((await fetch(diffUrl.replace(changedVersion.document.id, randomUUID()))).status, 404);
  assert.equal((await fetch(diffUrl + "&database=private")).status, 400);
  assert.equal((await fetch(diffUrl, { method: "POST" })).status, 405);
  const oldUploadedDocument = await (await fetch(`http://127.0.0.1:${webPort}/v1/workbench/documents/${importedFile.document.id}?${new URLSearchParams({ checksum: importedFile.document.checksum, library_id: sources.library.id })}`)).json();
  assert.equal(oldUploadedDocument.content.text, upload.toString("utf8"));
  const restoredVersion = await (await fetch(`${importUrl}?${new URLSearchParams({ filename })}`, { method: "POST", headers: importHeaders, body: upload })).json(); assert.equal(restoredVersion.document.reverted, true);
  const afterRevert = await (await fetch(uploadedHistoryUrl)).json(); assert.equal(afterRevert.headDocumentId, importedFile.document.id); assert.equal(afterRevert.relation, "current"); assert.equal(afterRevert.headReverted, true);
  assert.equal((await (await fetch(uploadedHistoryUrl.replace("offset=0", "offset=1"))).json()).items.length, 1);
  assert.deepEqual((await (await fetch(diffUrl)).json()).items, changedDiff.items, "diff_changed_after_revert");
  const jobId = randomUUID(), jobFilename = "任务 上传 重试.md";
  const jobHeaders = { ...importHeaders, "x-knowledge-request": jobId };
  const jobPath = `${importUrl}/jobs?${new URLSearchParams({ filename: jobFilename, policy: "version" })}`;
  const jobResponse = await fetch(jobPath, { method: "POST", headers: jobHeaders, body: upload });
  assert.equal(jobResponse.status, 200, "import_job_create_failed");
  const job = await jobResponse.json(); assert.equal(job.status, "completed"); assert.equal(job.attempts, 1);
  const repeatedJob = await (await fetch(jobPath, { method: "POST", headers: jobHeaders, body: upload })).json();
  assert.equal(repeatedJob.result.document.id, job.result.document.id); assert.equal(repeatedJob.attempts, 1);
  const skipJob = await (await fetch(`${importUrl}/jobs?${new URLSearchParams({ filename: jobFilename, policy: "skip" })}`, {
    method: "POST", headers: { ...importHeaders, "x-knowledge-request": randomUUID() }, body: Buffer.from("knowledge changed") })).json();
  assert.equal(skipJob.status, "skipped"); assert.equal(skipJob.result.document.id, job.result.document.id);
  const failedId = randomUUID();
  const failedJob = await (await fetch(`${importUrl}/jobs?filename=invalid.txt&policy=version`, { method: "POST", headers: { ...importHeaders, "x-knowledge-request": failedId }, body: Buffer.from([255]) })).json();
  assert.equal(failedJob.status, "failed"); assert.equal(failedJob.error, "import_encoding_invalid"); assert.equal(failedJob.retryable, false);
  assert.equal((await fetch(`${importUrl}/jobs/${failedId}/retry?attempt=1`, { method: "POST", headers: importHeaders })).status, 409);
  const taskUrl = `http://127.0.0.1:${webPort}/v1/workbench/tasks`, taskId = randomUUID();
  const taskHeaders = { origin: importOrigin, "content-type": "application/json", "x-knowledge-intent": "task-save", "x-knowledge-library": sources.library.id };
  const taskContent = { title: "Knowledge 任务工作台 D13", body: "knowledge d13crosssession 中文😀\n任务正文", state: "doing" };
  const taskCapability = await (await fetch(`${taskUrl}/capabilities`, { headers: { origin: importOrigin } })).json(); assert.equal(taskCapability.enabled, true); assert.equal(taskCapability.libraryId, sources.library.id);
  const taskResponse = await fetch(`${taskUrl}/${taskId}?revision=0`, { method: "POST", headers: taskHeaders, body: JSON.stringify(taskContent) });
  assert.equal(taskResponse.status, 200, "task_save_unavailable");
  const task = await taskResponse.json(); assert.equal(task.indexStatus, "indexed"); assert.equal(task.body, taskContent.body); assert.equal(task.revision, 1);
  assert((await readFile(database + `.workbench-imports/tasks/${taskId}.md`, "utf8")).includes(taskContent.body));
  assert.deepEqual(await (await fetch(`${taskUrl}/${taskId}?revision=0`, { method: "POST", headers: taskHeaders, body: JSON.stringify(taskContent) })).json(), task);
  const taskSearch = await (await fetch(searchUrl, { method: "POST", headers: searchHeaders, body: JSON.stringify({ query: "d13crosssession" }) })).json();
  assert(taskSearch.hits.some(hit => hit.documentId === task.document.id), "another_api_session_cannot_search_task");
  const taskChanged = { ...taskContent, state: "done", body: "knowledge d13updated 中文😀\n已完成任务" };
  const taskNext = await (await fetch(`${taskUrl}/${taskId}?revision=1`, { method: "POST", headers: taskHeaders, body: JSON.stringify(taskChanged) })).json();
  assert.equal(taskNext.indexStatus, "indexed"); assert.equal(taskNext.revision, 2); assert.equal(taskNext.document.sourceId, task.document.sourceId); assert.notEqual(taskNext.document.id, task.document.id);
  assert.equal((await fetch(`${taskUrl}/${taskId}?revision=1`, { method: "POST", headers: taskHeaders, body: JSON.stringify(taskContent) })).status, 409);
  assert.equal((await fetch(`${taskUrl}/${taskId}?revision=2`, { method: "POST", headers: { ...taskHeaders, origin: "https://evil.example" }, body: JSON.stringify(taskContent) })).status, 403);
  const duplicate = spawnSync(process.execPath, args, { cwd: root, env: process.env, stdio: "ignore", timeout: 15000 });
  assert.equal(duplicate.status, 1, "duplicate_launcher_was_not_rejected");
  assert.equal((await (await fetch(url)).json()).state, "ready", "duplicate_launcher_interrupted_owned_service");
  await requestStop(launcher);
  assert(await closed(apiPort) && await closed(webPort), "launcher_ports_still_open");
  const restarted = processes.spawn(process.execPath, args.filter(arg => arg !== "--enable-import"), { cwd: root, env: process.env, stdio: ["pipe", "ignore", "inherit"] });
  restarted.once("error", () => {});
  await ready(url, restarted);
  assert.equal((await (await fetch(`${taskUrl}/capabilities`, { headers: { origin: importOrigin } })).json()).enabled, false);
  assert.deepEqual(await (await fetch(`${taskUrl}/${taskId}`, { headers: { origin: importOrigin } })).json(), taskNext, "task_not_persisted_after_restart");
  assert.equal((await (await fetch(`${taskUrl}?offset=0`, { headers: { origin: importOrigin } })).json()).total, 1);
  assert.equal((await fetch(`${taskUrl}/${taskId}?revision=2`, { method: "POST", headers: taskHeaders, body: JSON.stringify(taskContent) })).status, 403);
  const resumedTaskSearch = await (await fetch(searchUrl, { method: "POST", headers: searchHeaders, body: JSON.stringify({ query: "d13updated" }) })).json();
  assert(resumedTaskSearch.hits.some(hit => hit.documentId === taskNext.document.id), "readonly_restarted_session_cannot_search_task");
  const readonlyCapability = await (await fetch(`${importUrl}/capabilities`, { headers: { origin: importOrigin } })).json();
  assert.equal(readonlyCapability.enabled, false);
  assert.equal((await fetch(evidenceUrl)).status, 200, "readonly_evidence_unavailable");
  const readOnlySearch = await fetch(searchUrl, { method: "POST", headers: searchHeaders, body: JSON.stringify({ query: "knowledge" }) });
  assert.equal(readOnlySearch.status, 200, "readonly_search_unavailable"); assert((await readOnlySearch.json()).hits.length > 0);
  assert.equal((await fetch(`${importUrl}?filename=x.txt`, { method: "POST", headers: importHeaders, body: upload })).status, 403);
  assert.equal((await fetch(documentUrl)).status, 200, "readonly_document_unavailable");
  assert.equal((await fetch(diffUrl)).status, 200, "readonly_diff_unavailable");
  assert.equal((await fetch(contextUrl, { method: "POST", headers: contextHeaders, body: JSON.stringify(contextBody) })).status, 200, "readonly_context_unavailable");
  const history = await (await fetch(`${importUrl}/jobs`, { headers: { origin: importOrigin } })).json();
  assert.equal(history.total, 3); assert(history.items.some(item => item.id === jobId && item.status === "completed"));
  assert.equal((await fetch(`${importUrl}/jobs/${failedId}/retry?attempt=1`, { method: "POST", headers: importHeaders })).status, 403);
  await requestStop(restarted);
  assert(await closed(apiPort) && await closed(webPort), "restart_ports_still_open");
  const resumed = processes.spawn(process.execPath, args, { cwd: root, env: process.env, stdio: ["pipe", "ignore", "inherit"] });
  resumed.once("error", () => {}); await ready(url, resumed);
  const persisted = await (await fetch(jobPath, { method: "POST", headers: jobHeaders, body: upload })).json();
  assert.equal(persisted.id, jobId); assert.equal(persisted.result.document.id, job.result.document.id); assert.equal(persisted.attempts, 1);
  assert.deepEqual(await (await fetch(`${taskUrl}/${taskId}?revision=1`, { method: "POST", headers: taskHeaders, body: JSON.stringify(taskChanged) })).json(), taskNext);
  const finalDocuments = await (await fetch(`${libraryUrl}/documents`)).json();
  assert.equal(finalDocuments.library.documentCount, 6, "job_replay_or_skip_created_duplicate_document");
  await requestStop(resumed); assert(await closed(apiPort) && await closed(webPort), "resumed_ports_still_open");
  const result = { passed: true, workbenchVersion: "0.1.0-d13", platform: process.platform, architecture: process.arch, node: process.version, runtime: diagnostic.report,
    isolatedPath: !!process.env.KNOWLEDGE_RUNTIME,
    checks: ["D13 本机任务 Markdown 文件与索引", "D13 独立会话检索任务", "D13 编辑版本与重复保存幂等", "D13 冲突与跨来源写入拒绝", "D13 重启后任务和只读检索保留", "D13 只读宿主拒绝保存", "D11 真实上下文原文、Unicode、引用与预算", "D11 超预算、非法控制与库绑定拒绝", "D11 默认只读上下文可用", "D10 compare_documents 真实修改与两侧原文", "D10 双版本 checksum 与缺失版本错误", "D10 回退后固定比较不变", "D10 默认只读运行时差异可用", "D9 发布记录当前版本与分页", "D9 document/lineage 真实段落入口", "D9 历史库绑定与非法控制拒绝", "D9 更新后旧全文保留", "D9 回退选择较早导入版本", "D8 文档全文、来源与 checksum 校验", "D8 固定文档版本与非法控制拒绝", "D7 真实完整证据与 Unicode 字符范围", "D7 内容 hash 与文档版本锚点", "D7 证据库绑定与错版本拒绝", "FTS5 建表写入与匹配", "中文和空格路径真实导入", "真实健康与管理读取", "零预算 lexical 上下文检索", "D6 真实 lexical/active 检索与只读校验", "D6 无匹配与非法控制区分", "D6 资料库绑定与默认只读检索", "真实来源与文档列表", "来源筛选与绑定资料库身份", "只读列表不修改数据库", "写入、跨来源和任意数据库参数拒绝", "真实单文件上传与结果可查询", "默认只读启动拒绝导入", "服务端导入记录与失败原因", "同请求与重试幂等", "同名跳过不创建版本", "重启后记录保留且不重复导入", "重复启动拒绝且原服务保留", "启动器正常停止", "原端口再次启动并停止", "停止后 API 与 Web 端口关闭"], verifiedAt: new Date().toISOString() };
  const name = `d13-${process.platform}-${process.arch}-${diagnostic.report.frozen ? "frozen" : "python"}.json`;
  await mkdir(resolve(root, "verification"), { recursive: true });
  await writeFile(resolve(root, "verification", name), JSON.stringify(result, null, 2) + "\n");
  console.log(JSON.stringify(result));
} finally {
  await processes.stop();
  if (originalPath === undefined) delete process.env.PATH; else process.env.PATH = originalPath;
  await rm(temporary, { recursive: true, force: true });
}
