import type { ChatCapability, ChatSession } from "./contracts";
const stamp = "2026-12-15T00:00:00Z";
export const sampleCapability: ChatCapability = {
  schemaVersion: 1,
  libraryId: "sample",
  enabled: true,
  models: [
    {
      id: "sample-general",
      label: "通用模型样例",
      provider: "openai",
      model: "演示模型",
      baseUrl: "https://example.invalid/v1",
      keyEnv: "",
      categories: ["general", "translation"],
      maxInputChars: 32000,
      maxOutputTokens: 2048,
      enabled: true,
      credentialsReady: false,
    },
    {
      id: "sample-code",
      label: "编程模型样例",
      provider: "anthropic",
      model: "演示模型",
      baseUrl: "https://example.invalid/v1",
      keyEnv: "",
      categories: ["code", "reasoning"],
      maxInputChars: 64000,
      maxOutputTokens: 4096,
      enabled: true,
      credentialsReady: false,
    },
  ],
};
export function sampleSession(): ChatSession {
  return {
    schemaVersion: 1,
    format: "knowledge-chat",
    id: "dc05a5a4-b5e1-48be-a555-f1f1826c1d53",
    title: "跨模型接续 · 公开样例",
    createdAt: stamp,
    updatedAt: stamp,
    revision: 1,
    libraryId: "sample",
    messages: [
      {
        id: "dab79f19-5c53-4ebd-8a98-d0bcb5337e16",
        parentId: null,
        role: "user",
        content: "帮我整理 Knowledge 的使用步骤，下一轮换一个模型继续。",
        blocks: [],
        createdAt: stamp,
        metadata: {},
      },
      {
        id: "37a97d73-c1d1-41b5-b7d3-17948bd8bfc0",
        parentId: "dab79f19-5c53-4ebd-8a98-d0bcb5337e16",
        role: "assistant",
        content:
          "先导入资料、检索并核对证据，再保存任务与交接。会话的下一轮可以使用其他模型，已有消息仍保留在同一条分支。此段为固定公开样例。",
        blocks: [],
        createdAt: stamp,
        metadata: { modelId: "sample-general", provider: "openai" },
      },
    ],
    activeLeafId: "37a97d73-c1d1-41b5-b7d3-17948bd8bfc0",
    requests: [],
    source: { format: "sample" },
    warnings: ["公开样例不调用模型 API；样例会话保存在当前浏览器。"],
  };
}
