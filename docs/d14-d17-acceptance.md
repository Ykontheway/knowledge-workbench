# D14—D17 开发与验收记录

日期：2026-12-14。工作分支：`aime/d1-workbench-entry`。工作台版本：`0.1.0-d17`；Python 核心继续固定 `knowledge-ykforward==0.1.0`。

## 范围和状态

| 任务 | 已实现能力 | 验收状态 |
|---|---|---|
| D14 | 候选／确认决策、交接摘要、待办、保存后版本化 Markdown 导出 | 隔离库持久化、重启、浏览器样例与非法字段验证通过 |
| D15 | 两客户端配置生成、macOS／Windows 绝对路径模板、固定宿主和资料库绑定 | 生成、复制、参数校验和默认只读接口验证通过 |
| D16 | 固定只读 stdio MCP、六工具、真实任务检索／证据／版本化交接和修复提示 | Linux／Windows 最新 CI 通过；macOS 前一提交通过，最新复验排队中 |
| D17 | 任务接续指令、双客户端操作指引、实际导出工具记录的配对与共同引用校验器 | 实现与合成协议测试通过；两端已登录真实客户端验收待完成 |

任务记录新增字段兼容旧 D13 数据，不改原数据库 schema。确认决策需要显式保存，候选在交接中独立保留。未保存草稿不可导出。交接绑定任务 ID、版本、资料库和真实已索引文档；正文中的 HTML、围栏和 CRLF 使用文本保留。

MCP 增加 `get_task_handoff`，只读取指定当前任务版本，核对知识库 documents 中的 checksum 和来源；旧 revision、未确认索引或文档锚点变化均拒绝。使用只读 SQLite 会话，不增加写工具。SDK 真实 stdio 自检与客户端安装检测分别标记 scope，不生成客户端已使用的成功状态。

配置和诊断接口仅接受固定路径与明确 DTO。诊断沿用服务读凭据、同源请求与资料库绑定，浏览器不能指定待执行命令、数据库或任意路径。请求和响应限制大小，子进程有超时，失败不显示成功。修复 Python symlink 解析丢失虚拟环境，以及 MCP 错误污染 stdout 的问题。

## 可复验命令

```bash
pnpm verify
pnpm verify:preview
python -m unittest discover -s runtime -p 'test_*.py' -v
node scripts/verify-runtime.mjs
node scripts/build-runtime.mjs
# Linux 示例，其他系统使用自己的运行时路径
KNOWLEDGE_RUNTIME="$PWD/.runtime/dist/knowledge-runtime/knowledge-runtime" node scripts/verify-runtime.mjs
```

测试使用隔离临时库和合成内容，不使用用户私人资料。真实 stdio 检查包括任务检索命中、EvidenceDTO 的原文字符范围和 hash 校验、交接结构完全相同、当前版本和文档锚点核对；只读检查核对知识库和任务库文件 hash 保持相同。重启后仍可用默认只读服务完成自检。

首次前端全量测试与打包同时运行时出现旧异步 hash 测试调度超时。将 Vitest 并发限制为两进程，保留原功能断言和测试时限后复验。复验前端 746 项通过、2 项既有跳过，公开预览 119 项与 17 个静态文件通过；Python 96 项通过，Linux 系统／打包运行时各 50 项通过。详细统计见 `d14-d17-verification.json`。

## D17 实机缺口

当前本机未发现 Cursor／Claude Code 的 PATH 或常见精确安装入口，沙箱 Claude Code 2.1.215 未登录。没有真实双客户端调用记录。宿主 SDK 子进程验证不能替代两个客户端，校验器的合成记录也不能计为实机成功。D17 需按 `docs/ai-client-handoff.md` 在两个实际已登录客户端完成同一任务、同一引用和继续工作核对。

本轮已授权推送当前开发分支，包含之前尚未推送的 D12／D13 提交。不合并 main，不创建 Release，不发布 PyPI；公开预览仅合成样例。已完成当前分支推送，正式 Pages 发布成功；具体结果见下文。


## 公开预览核对

临时体验：https://7d0446185958.aime-app.bytedance.net/#tools?mode=sample 。本轮云端浏览器访问该站点，原生输入与按钮确认决策、保存摘要和两行待办，改变文档查询参数后真实重新加载，仍能读回 confirmed 决策和相同待办；原生剪贴板与交接 Markdown 完全相同。任务链接携带 ID／revision，工具页显示对应接续指令；Windows 模板与两个配置 JSON 一致，原生复制相同，公开自检按钮和接续执行保持禁用，live 入口被阻断。

17 个线上文件均通过逐文件 HTTP 字节一致核对。视觉检查未发现重叠、溢出或乱码，控制台为空；部署和复验的自动网络捕获均为 `inconclusive: no_network_requests_observed`，不计为通过。浏览器请求列表也为空，不能据此推断网络覆盖；上述交互、单元隔离测试和 HTTP 检查为独立证据。会话已释放。


## 远端与跨平台收尾

功能提交及此前 D12／D13 的四个本地提交均已推送 `aime/d1-workbench-entry`。当前代码提交为 `3304929`，包含非字符串任务 ID 拒绝校验；本轮后续仅回填文档。

[最新运行时流水线](https://github.com/Ykontheway/knowledge-workbench/actions/runs/49276502907)的 Linux、Windows 已通过：各自的系统 Python 和打包运行时均完成 50 项检查，实际下载的四份 Manifest 与版本 0.1.0-d17 一致。macOS 最新任务仍排队，不能记为已执行。[前一提交 048dfbd 的运行](https://github.com/Ykontheway/knowledge-workbench/actions/runs/49275959609)三平台全部通过，其中 macOS arm64 的系统／打包运行时也各完成 50 项；这不替代最后一项输入校验修补的 macOS 复验。

Windows 首轮暴露 D13 测试使用默认 cp1252 读取中文，以及替换隔离数据库前未释放 SQLAlchemy 连接池的问题。已显式读取 UTF-8，并在替换测试文件前关闭连接池；最新 Windows 全流程通过。早期使用 POSIX 固定路径的配置测试也改为平台原生绝对路径。旧失败／被替代取消的运行不计入成功验收。

[正式 Pages](https://ykontheway.github.io/knowledge-workbench/#tools?mode=sample)已通过[发布流水线](https://github.com/Ykontheway/knowledge-workbench/actions/runs/49275137440)，17 个公开文件与本次构建逐字节一致；匿名访问、仓库子路径、公开回放资源和 hash 刷新四项 HTTP 检查通过。后续 Python／测试修补未改变前端构建。D17 真实双客户端使用仍待完成，公开站点不执行本机工具。
