import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { validateRequest, trustedFrame } from "./bridge.mjs";
const make = changes => ({ path: "/v1/workbench/search", method: "POST", headers: { "content-type": "application/json" }, body: new Uint8Array([123, 125]), id: randomUUID(), ...changes });
test("IPC 拒绝 URL、管理之外的操作和未知凭据头", () => {
  for (const path of ["https://example.org", "//localhost/x", "/../../etc/passwd", "/v1/mutations/commands", "/file/read", "/v1/workbench/search#x", "/v1/workbench/search\\x"]) assert.throws(() => validateRequest(make({ path })));
  for (const headers of [{ authorization: "secret" }, { cookie: "x" }, { origin: "http://localhost" }, { host: "evil" }, { "content-type": "x\r\ny" }]) assert.throws(() => validateRequest(make({ headers })));
  assert.throws(() => validateRequest(make({ method: "DELETE" })));
  assert.throws(() => validateRequest(make({ body: new Uint8Array(1024 * 1024 + 1) })));
  assert.throws(() => validateRequest(make({ method: "GET" })));
  assert.throws(() => validateRequest(make({ command: "kill" })));
  assert.equal(validateRequest(make({})).bytes.length, 2);
});
test("仅可信主窗口与主 frame 可调用 IPC", () => {
  const frame = { url: "knowledge://app/index.html#home" }, contents = { mainFrame: frame }, window = { isDestroyed: () => false, webContents: contents };
  assert(trustedFrame({ sender: contents, senderFrame: frame }, window));
  assert(!trustedFrame({ sender: {}, senderFrame: frame }, window));
  assert(!trustedFrame({ sender: contents, senderFrame: { url: frame.url } }, window));
  frame.url = "https://example.org";
  assert(!trustedFrame({ sender: contents, senderFrame: frame }, window));
});
test("聊天归档单独支持 4 MiB，其他请求仍保持 1 MiB", () => {
  const body = new Uint8Array(1024 * 1024 + 1);
  assert.equal(validateRequest(make({ path: "/v1/workbench/chat/import", body })).bytes.length, body.length);
  assert.throws(() => validateRequest(make({ path: "/v1/workbench/imports", body })));
  assert.throws(() => validateRequest(make({ path: "/v1/workbench/chat/import", body: new Uint8Array(4 * 1024 * 1024 + 1) })));
});
