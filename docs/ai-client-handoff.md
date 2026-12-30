# D15—D17：两个 AI 客户端使用同一任务

## 准备和配置

先更新工作台运行时的 `[api,mcp]` 依赖，用 `--enable-import` 启动本机服务，允许本次保存任务。

打开任务工作台，新建一项独立的测试任务。写上标题、工作内容、交接摘要和待办，把待定的方案和已经确认的决定分开记录。保存后，等页面提示「已保存文件并加入索引」，再从交接记录中选择「到 AI 工具接续此版本」。

本机工具页生成当前宿主的绝对 Python 路径、工作台入口与资料库路径，并绑定当前资料库 ID。复制 Cursor 配置，合并到所选项目的 `.cursor/mcp.json`；复制 Claude Code 配置，合并到该项目的 `.mcp.json`。两个配置使用同一个 `knowledge` MCP 入口。保留项目已有 `mcpServers` 条目，不把当前项目的配置覆盖到其他项目。

使用 Python 模式时 command 指向该虚拟环境解释器，args 含工作台 `runtime/entry.py`；使用打包模式时 command 指向 D17 工作台运行时，args 不含 Python 入口。原包的 `knowledge-mcp` 只有原五个工具，不提供新增的任务交接。公开网页只有示例路径，无法检测本机实际文件；在本机页面读取配置并自检才会执行真实入口。

Cursor 在 MCP 设置中启用该项目的 knowledge 服务。Claude Code 接受项目 MCP 配置后用 `/mcp` 查看服务；遵循客户端自身的项目授权提示。工作台不会替用户修改全局配置、登录 AI 客户端或生成 API Key。

## 宿主自检

在工具页输入任务标题中的检索关键词，主动运行真实 stdio 自检。宿主执行固定命令，初始化并列出六个只读工具：`search`、`build_context`、`get_evidence`、`get_lineage`、`compare_documents`、`get_task_handoff`。带任务链接时，还需实际检索命中该任务，核对当前文档版本和交接 hash。

缺少 MCP 依赖时安装 `requirements-local.txt` 或重新构建。任务未索引时回到工作台核对后重新索引。版本冲突或资料库变化时重新读取、生成配置再验收。自检的 `scope` 是 `host-stdio`，`clientVerified` 始终为 false，不能据此判定 Cursor 或 Claude Code 已使用。

## 双客户端实机验收

1. 在两个已安装、已登录的客户端中，分别打开配置所在的项目和一个新会话，记录实际客户端名称和版本。
2. 使用工作台生成的接续指令，实际调用 `get_task_handoff(task_id, revision)`，核对任务 ID、revision、libraryId、document ID／sourceId／checksum 和 handoffSha256。
3. 以任务标题调用 `search`，将 `source_id` 固定到交接返回的来源；再调用 `get_evidence`。记录原文引用的 unit ID、内容 hash 和文档 checksum。两个客户端应至少核对同一条真实证据。
4. 基于相同任务提出下一项待办的工作建议，保留已确认决策；候选仍是候选。人工核对回答确实使用了工具返回的原文。需要更新任务时回工作台显式保存。
5. 保存客户端导出的实际工具调用及结果，核对来源和会话，禁止把模型最后一句「全部通过」作为验收证据。任务发生更新就停止并重新生成当前版本的交接，不混用两个版本。

## 导出记录校验

`scripts/verify-client-traces.py` 接受 JSONL 中 `message.content`（或顶层 `content`）的 `tool_use`／`tool_result` 配对。tool_use 的 `id` 对应 tool_result 的 `tool_use_id`；工具名使用 `mcp__knowledge__get_task_handoff`、`mcp__knowledge__search`、`mcp__knowledge__get_evidence`。结果是 JSON 文本或一个 `text` 内容块，可包含 MCP `structuredContent`。这是当前校验器支持的导出格式，尚未在本轮实际 Cursor 导出中验证；不支持的客户端格式应保留原始文件并补适配，不能手工编造工具结果。

原始记录可能含资料正文，保存在本机 `verification/` 等忽略目录，不推送原始会话。校验器只输出必要版本和引用锚点、客户端版本、trace SHA-256；不输出正文、命令路径或凭据，不覆盖现有结果。

```bash
python scripts/verify-client-traces.py \
  --database /absolute/path/isolated-library.db \
  --task-id <task-uuid> --revision <saved-revision> \
  --claude-trace verification/claude.jsonl --claude-version <actual-version> \
  --cursor-trace verification/cursor.jsonl --cursor-version <actual-version> \
  --output verification/client-handoff.json
```

仅在两端都有真实配对调用、相同交接版本以及共同引用时输出 `validationStatus: matched`。记录来源不能通过文本解析鉴定，因此仍输出 `clientVerified: false`、`provenanceReviewRequired: true`。操作者必须核实这些文件确实来自所记录客户端的真实会话，并完成继续工作的人工核对后才能将 D17 记为通过。合成测试记录只用于验证校验器。

## 本轮条件与官方资料

截至 2026-12-14，本机 PATH 和常见精确安装路径未发现 Cursor／Claude Code；沙箱 Claude Code 2.1.215 未登录。因而 D17 双客户端实机调用尚未完成。

配置参考：[Claude Code MCP 文档](https://code.claude.com/docs/en/mcp)、[Cursor MCP 文档入口](https://cursor.com/docs/context/mcp)、[Cursor CLI MCP 入口](https://cursor.com/docs/cli/mcp)。本轮 Cursor 官方入口返回内容出现 Grok Build 品牌和 grok CLI，与计划指定的 Cursor 名称有冲突；页面仍描述 `.cursor/mcp.json` 兼容配置。本轮只使用其标准 stdio 配置结构，不将 grok 当作 Cursor 验收，也不声称该入口完成了实际 Cursor 的版本核验。
