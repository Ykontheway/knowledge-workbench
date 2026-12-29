# D11 上下文预览验收

日期：2026-12-11。工作台 `0.1.0-d11`，Python 保持 `knowledge-ykforward[api]==0.1.0`。原计划要求本机复用 `build_context`、公开预置回放、展示证据与参数范围；复制和下载属于 D12。

## 实现与体验

首页、侧栏与检索页提供上下文入口。`#context?mode=live` 输入单行查询、字符预算和证据上限，点击生成；`#context?mode=sample` 选择四条预置查询及四组预算。查询不进入 URL 或浏览器存储。

直接调用包的 `KnowledgeLibrary.build_context`，使用 lexical / active、`top_k=5`、`include_stale=False`，只允许 `query`（1—2000 字符）、`maxChars`（0—16000）及 `maxUnits`（1—5）。默认只读启动可用，不增加 Python 包依赖，不变更核心 schema，不代表已接入 AI 客户端。

上下文原样保留 `context_text`，预算包含引用和元数据，字符数采用 Unicode code point，与 Python `len` 一致。每份段落整段选入或跳过；展示选入标签、完整原文、章节、范围、来源 URI、文档 ID、checksum、lineage 和固定版本证据入口。列出预算、条数、状态、重复或重叠等服务端跳过原因。成功空匹配、预算导致未选入和请求失败分别提示。

`POST /v1/workbench/context` 仅接受三个字段和空 query string，要求同源、意图与启动时资料库身份，代理仅注入读凭据，不转发 cookie。请求上限 8 KiB、响应上限 256 KiB；响应和错误禁缓存，原始异常不透传。后端核对包的完整上下文模型并逐项读取固定证据；代理与前端核对参数、连续引用、原文范围、完整上下文渲染与 SHA-256。HTML 按文本展示。更改参数、取消和模式切换清空结果，迟到请求不能覆盖新页面。

16 份公开上下文由真实 0.1.0 隔离库生成；生成前在该测试库将来源 URI 和文档 locator 绑定公开快照 URI，随后调用同一上下文接口，正文、版本、发布记录与 lineage 不变。四个查询 × 四种预算为正常 8000/5、单条 8000/1、500/5 及零预算 0/5。选入条数为 `2,1,0,0,2,1,0,0,1,1,0,0,0,0,0,0`。逐项校验快照 head、active 状态、原文、范围与 checksum；公开页不接受个人查询、不访问本机服务。

## 已完成检查

| 项目 | 结果 |
| --- | --- |
| 前端类型、契约、测试与构建 | 709 项通过，2 项既有上游实机测试跳过 |
| D11 页面、客户端、公开隔离与代理 | 18 项通过 |
| Python 全量 | 79 项通过，D11 8 项 |
| Linux 系统运行时 | 38 项通过，含真实上下文、Unicode、预算、非法参数、库绑定及默认只读 |
| 公开样例复现 | 16 份通过 |
| 公开预览构建 | 110 项通过，17 个静态文件检查通过 |
| Linux 新构建打包运行时 | 38 项通过，隔离系统 Python |
| 三平台 CI | Linux、macOS、Windows 各 79 项 Python 测试通过，六份系统／打包运行时记录各 38 项通过 |
| 正式 Pages | 16 组上下文回放逐项浏览器核对、证据跳转、本机入口阻断、实际刷新通过；17 个线上文件与构建一致 |
| 视觉与网络 | 页面无明显重叠、溢出或遮挡，控制台为空；自动网络检查重试后仍为 inconclusive |

独立窄屏、最低 OS、桌面安装、token 预算、复制下载及 AI 客户端接入未计入本轮通过项。机器记录见 [d11-verification.json](d11-verification.json)。

## 推送与公开体验

功能提交 `096eaf1bbd7e45f27c3ef48f7c3fa6e33512cf5e` 已推送 `aime/d1-workbench-entry`，包含本地未推送的 D9、D10 提交。没有合并 main、创建 PR 或发行 Python 包。

[打开正式 D11 上下文预览](https://ykontheway.github.io/knowledge-workbench/#context?mode=sample)。选择“健康检查”和默认预算，点击“查看预置上下文”，可核对 2 条原文和固定证据；单条预算选入 1 条，500 或 0 字符预算显示跳过原因，“无匹配演示ZXQ928”显示成功无匹配。公开站点支持匿名访问，无需安装 Python。

[三平台验证运行](https://github.com/Ykontheway/knowledge-workbench/actions/runs/48730509566)与 [Pages 发布运行](https://github.com/Ykontheway/knowledge-workbench/actions/runs/48730509554)均成功，均对应功能提交。已下载三平台实际记录，每份记录明确标识 D11、平台、系统或打包模式和 38 项检查；远端日志确认每个平台 79 项 Python 测试通过。

云端浏览器检查了本机隔离库与正式 Pages。本机两份证据的 `context_text`、原文、Unicode 字符数与实际服务一致，使用 1436 字符；固定证据跳转与零预算／无匹配区分通过。公开站点 16 组回放的 DOM 原文、上下文、hash、数量和固定链接与生成样例逐项一致。实际刷新 timeOrigin 从 `1796971542651` 变为 `1796971678015`，hash 保留，重新提交样例仍与原文一致。公开本机入口被阻断，个人输入与 `/v1/` 请求为零。

17 个线上文件均 HTTP 200，与本地预览构建逐字节一致；匿名 HTTP、子路径和 hash 刷新检查通过。两次视觉检查无明显布局问题，控制台为空，但自动网络捕获仍为 `inconclusive / no_network_requests_observed`，不计为该项通过。浏览器已归还，测试 API 8151／Web 5191 端口关闭。
