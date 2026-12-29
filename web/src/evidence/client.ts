import { workbenchFetch } from "../shared/workbenchFetch";
import { readBoundedBytes } from "../shared/readBoundedBytes";
import { MAX_EVIDENCE_BYTES, validateEvidence, type EvidenceData } from "./contracts";
import { evidencePath, validReference, type EvidenceReference } from "./route";
import { sampleEvidence } from "./sample";

export async function loadEvidence(reference: EvidenceReference, preview: boolean, signal: AbortSignal) {
  if (!validReference(reference)) throw Error("evidence_invalid_reference");
  if (reference.mode === "sample") return verifyContent(sampleEvidence(reference));
  if (preview) throw Error("evidence_live_disabled");
  const response = await workbenchFetch(evidencePath(reference), { signal, method: "GET", credentials: "omit", redirect: "error", headers: { accept: "application/json" } });
  if (!response.ok) { await response.body?.cancel(); throw Error(`evidence_http_${response.status}`); }
  if (!response.headers.get("content-type")?.startsWith("application/json")) throw Error("evidence_invalid_response");
  const value: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await readBoundedBytes(response, MAX_EVIDENCE_BYTES)));
  return verifyContent(validateEvidence(value, reference));
}
async function verifyContent(data: EvidenceData) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(data.evidence.text));
  const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  if (hash !== data.evidence.content_hash) throw Error("evidence_invalid_response");
  return data;
}
export function evidenceError(error: unknown): string {
  const code = error instanceof Error ? error.message : "";
  if (code === "evidence_http_409" || code === "evidence_version_mismatch") return "资料库或版本引用不匹配，证据未确认。请返回检索重新核对；不会自动显示另一版本。";
  if (code === "evidence_http_404" || code === "evidence_http_410" || code === "evidence_not_found") return "此证据或其版本锚点不可用。请核对引用，或检查是否使用 D7 工作台运行时。";
  if (code === "evidence_http_413") return "此段落超过详情读取上限，未展示截断正文。请在本机核对原文。";
  if (code === "evidence_http_401" || code === "evidence_http_403") return "证据读取未获授权，请检查本机启动配置。";
  if (code === "evidence_invalid_reference") return "证据地址参数无效，请从检索结果重新打开。";
  if (code === "evidence_invalid_response" || error instanceof SyntaxError) return "证据响应不完整或与引用不一致，本次证据未确认。";
  return "证据读取未完成，请检查服务后重试。";
}
