# D9 历史版本浏览验收

执行日期：2026-12-10。版本 `0.1.0-d9`，Python 固定 `knowledge-ykforward[api]==0.1.0`。本轮开发、本地提交及临时样例预览，尚未推送 GitHub；正式 Pages 保持 D8。

## 交付范围

文档页增加历史版本选择与版本列表，每页十条，可翻页；每个版本保留独立文档 ID、checksum 与固定详情入口。“此版本的段落”可打开完整段落证据，证据页新增 lineage 跨版本追溯，链接固定到各版本的真实知识单元和原文。版本 hash 可刷新；历史列表分页刷新后回到第一页。

当前文档由上游 publication timeline 确定。复用 `build_timeline`、`head_at`、`first_published_at`、`resolve_status`、`stale_mark_at`，遵守显式发布和回退记录；没有显式发布记录的旧库按上游规则只读推断导入顺序。不会使用“最新导入”代替当前发布版本，不调用回填或状态物化。

“当前版本”“历史版本”“未发布版本”分别标识；当前段落为 active／stale，历史段落为 superseded／deleted。状态由日志解析，避免旧库的持久状态缓存误标历史证据。证据正文保留固定版本，浏览旧证据不会改变当前检索。D10 的版本差异查看按后续工单开发。

## 接口与公开模式

`GET /v1/workbench/history/<文档UUID>?checksum=<SHA256>&library_id=<库ID>&resource=versions|units|lineage&limit=10&offset=0`。lineage 另需 `lineage_id=<UUID>`；只接受唯一且完整的参数集合、GET 与空正文。版本和 lineage 绑定锚点文档的来源、checksum 与启动时资料库。同源代理注入读凭据，拒绝跨来源、额外路径、重复参数和写请求；错误响应不透传私有详情。

复用上游 `ManagementService.document`／`lineage` 分页，和独立的 `read_session` 只读 SQLite 事务；核对分页身份，发布关系在同一事务内读取。每页最多 100 条、offset 最多 100000，响应最多 2 MiB，源版本／相关修订／当前版本单元数量分别设 10000 上限。超限返回明确错误，不展示截断记录。失败可重试；分页与模式切换阻止晚到响应覆盖。

41 份公开历史响应和 29 个段落证据均来自重新构建的 0.1.0 demo 库，真实 document、lineage 和 revision 锚点与发行快照一致。生成器逐条核对 head、checksum、状态和内容 hash，Linux CI 加入可复现检查。公开页面只用包内样例，本机深链接被阻断，没有个人文件或查询输入。

## 已完成检查

| 检查 | 结果 |
| --- | --- |
| 前端完整、类型、契约与构建 | 673 项通过，2 项上游实机测试跳过 |
| 公开预览 | 105 项通过，17 个静态文件检查通过 |
| D9 页面、客户端、预览与代理专项 | 18 项通过 |
| Python 全量 | 63 项通过，含 D9 8 项 |
| 样例重新生成 | 41 份历史响应、29 份证据、4 份文档全文一致 |
| Linux 系统／新构建打包运行时 | 各 31 项检查通过；打包验证隔离系统 Python |
| 云端浏览器本机隔离库 | 历史原文、版本选择、段落证据、lineage、回退、刷新与错误引用通过 |
| D9 macOS／Windows CI | 待推送后执行 |
| 正式 GitHub Pages | 保持 D8，D9 待推送 |

浏览器使用独立中文 Markdown 测试库，旧文档 `1a6fedf3-7a89-47f1-9f87-ac32c76f2152`、新文档 `b509039f-ae08-40d4-bf6f-75d3350f5c65`，均包含 emoji 与两个段落。从旧文档实际选择新版本，原文从 `d9oldmarker` 切换为 `d9newmarker`；进入段落证据后 lineage 有两个版本，旧证据仍含旧标记。再次导入旧字节产生回退，实际刷新保留原证据引用，较早版本显示“当前版本”和“当前发布来自回退”。刷新前后 `performance.timeOrigin` 不同，确认实际重新加载。错误 checksum 显示版本不匹配，不显示正文或版本选择。

临时样例预览与视觉检查结果将在部署验收后回填。完整结构化记录见 [d9-verification.json](d9-verification.json)。最低 OS、桌面安装签名／公证、AI 客户端接入和独立窄屏视口不计入本轮已通过项目。
