# 统一会话、模型切换与自动路由

想导入聊天记录，或在同一段对话里换模型，请运行当前源码，在工作台打开「统一会话与模型」。旧版 Alpha 安装包和已上线的 Pages 样例还没有这些功能；要在桌面版使用，需要重新构建。此次更新没有发布新的核心 PyPI 包或正式安装包。

## 第一次使用

1. 在本机启动当前源码：`pnpm dev:local --enable-import`。也可以按桌面说明重新构建运行时与生产资源，打开工作台后停止服务、允许本次写入、再启动。
2. 打开「统一会话与模型」，点击「新建会话」，或展开「导入聊天记录」选择已有 JSON。
3. 展开「模型接入与路由顺序」，添加模型，填入 API 类型、基础地址和服务提供的模型 ID。配置多个模型后可调整顺序与擅长类别。
4. 填入密钥环境变量名，或输入仅用于本次服务的密钥，然后保存配置。环境变量须在启动工作台的进程中可用；从 Finder／开始菜单打开应用时通常没有终端中的环境变量，可使用本次服务密钥。
5. 选择「手动切换」和一个模型，发送消息。下一轮选择其他模型，当前分支的全部文本会随新请求发送。
6. 选择「自动路由」可根据本轮消息判断通用、编程、推理或翻译，也可显式选择类别。开启失败回退后，最多尝试 3 个已启用模型。
7. 查看「本轮路由与尝试」，确认实际模型、失败类别、耗时、输入字符数、服务返回的 token 用量和结束原因。
8. 在「导出与交接」下载 Knowledge JSON。另一台工作台导入后，可以选择原分支继续。Markdown 适合阅读或粘贴给外部工具。

模型密钥只保存在本机服务内存或由环境读取，不写入会话 SQLite、导出、备份或公开样例。停止服务后需重新输入临时密钥。模型请求由本机 Python 服务发出，前端不直接请求模型供应商。

## 支持的模型接口

| 类型 | 基础地址示例 | 请求接口 |
| --- | --- | --- |
| OpenAI 兼容 | `https://api.openai.com/v1` 或服务商提供的兼容地址 | `/chat/completions` |
| Anthropic | `https://api.anthropic.com/v1` | `/messages` |
| Gemini | `https://generativelanguage.googleapis.com/v1beta` | `/models/<模型ID>:generateContent` |
| 本机兼容服务 | `http://127.0.0.1:11434/v1` | OpenAI 兼容请求，无密钥时可用于本机服务 |

模型名称由用户填写，不假设账号能使用任何固定模型。基础地址不能带用户名、密码、查询参数或 fragment；远端服务使用 HTTPS，本机 HTTP 只接受回环地址，模型请求不跟随重定向。

当前适配文本、非流式回复和可选的结束／用量信息。供应商专属推理参数、实时语音、多模态生成、工具自动执行与 OAuth 账号统一管理没有加入本轮。使用只支持其他协议或特殊参数的模型，需要补充适配器。

接口依据：[OpenAI Chat Completions](https://developers.openai.com/api/reference/chat-completions/overview/)、[Anthropic Messages](https://docs.anthropic.com/en/api/messages)、[Gemini API](https://ai.google.dev/api/generate-content)。

## 会话与迁移范围

| 格式 | 导入内容 | 继续聊天时的处理 |
| --- | --- | --- |
| Knowledge JSON | 全部消息、父节点、活动分支、原始字段、来源与生成尝试 | 原消息 ID 和分支保留；历史 pending 标记 interrupted，不自动重发 |
| OpenAI messages JSON | `{ "messages": [...] }` 或消息数组；文本及内容块、原始消息 | 标准文本可直接继续；工具调用和附件需要明确按文本继续 |
| ChatGPT conversations.json | 单会话或会话数组，包含 mapping、current_node | 保留整个消息树并选择原活动分支；未知原字段保存在 source.raw |
| Claude conversations JSON | 单会话或会话数组，包含 chat_messages、sender、text／content | 转换为消息序列，原附件引用、工具内容与未知字段保留在原始记录 |
| Markdown 导出 | 全部消息与父消息标识 | 阅读和交接用途；重新导入完整结构应使用 Knowledge JSON |

附件引用保留不代表附件二进制文件已经复制；导入记录不会恢复外部客户端的登录、工具进程、私有数据库或执行状态。历史包含非文本内容时默认阻断模型请求，勾选「确认仅使用文本继续」后才按文本发送，原始记录仍保留在 JSON。

单次输入上限 4 MiB、50 个会话，每会话最多 2000 条消息；原始 JSON 与转换后的记录共同计入容量限制。导入先完整校验，再一次提交。相同 ID 和相同内容可重复导入；相同 ID 内容不同会整体拒绝，不覆盖已有会话。

会话和配置使用已有受管任务数据库中的独立表，随一致性备份保存。跨安装恢复时重绑定资料库身份，消息 ID、父节点和模型来源保持。密钥不随备份恢复。

## 路由、预算与失败处理

自动路由是可解释的规则：识别本轮消息类别，优先选配置中匹配该类别的模型，同一类别按用户配置顺序选择，再考虑其他已启用模型。它不会声称对质量或成本进行了训练优化。用户可指定类别，也可随时手动选模型。

输入字符上限是用户设置的保守预算，不是供应商 tokenizer 的精确 token 计算。超过预算会记录 `context_budget_exceeded`，开启回退时尝试其他候选；历史不会静默截断。输出 token 上限传给模型服务。没有配置价格，因此不估算费用。

开启回退后，网络失败、超时、缺失凭据、401／403／404／408／409／429、5xx 或输入预算不足可尝试下一候选；参数错误、内容阻断和凭据反射等不会自动继续。所有尝试按顺序记录，不能以生成了一条回复替代失败记录。

发送前先持久化用户消息和 pending 请求；每次完成的尝试单独保存。请求 ID 与正文指纹绑定，相同请求重放只返回已持久化结果，不重复调用模型。服务中断会标记 interrupted，用户确认后以新请求重试末条用户消息，不重复追加正文。

若页面显示发送结果未确认，先刷新查看状态。需要重放时使用「重发同一请求」；已确定失败后可更换模型，点击「用当前模型重试末条消息」。每个会话的 revision 防止其他页面覆盖较新历史。

## 公开样例与验证

`#chat?mode=sample` 展示固定合成会话，可新建样例、保存标题、选择分支与导出；样例保存在当前浏览器。它不接收密钥、不调用模型 API，外部聊天格式导入使用本机入口。公开预览构建阻断 live 路径。

本轮验证包括真实 SQLite、三个接口的本机 HTTP 夹具、前端读写与错误状态、冻结 Python／生产网关／桌面 IPC 接续、备份跨安装恢复。云端测试浏览器中实际执行本机 UI 配置、自动路由、429 回退与刷新恢复；Linux Electron 原有生产 UI 与独立 MCP 回归通过。HTTP 夹具使用合成回复，不能替代用户账号下的真实模型验收。本轮未在用户 Mac 或 Windows 桌面重新运行新增功能。

开发检查：

```sh
PYTHONPATH=runtime .venv/bin/python -m unittest runtime/test_chat.py -v
pnpm --dir web exec vitest run src/chat/ChatPage.test.tsx dev/chat-proxy.test.ts
pnpm build
node scripts/build-desktop.mjs --with-runtime
KNOWLEDGE_RUNTIME="$PWD/.runtime/dist/knowledge-runtime/knowledge-runtime" pnpm verify:chat
```

Windows 使用对应的 `.venv/Scripts/python.exe` 和 `knowledge-runtime.exe`。冻结运行时必须从当前源码重新构建。后端和前端全量检查、原有发行门禁继续有效，新增源码通过不等于旧候选已升级或正式发行。
