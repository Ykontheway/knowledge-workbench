# D3 资料库浏览验收

执行日期：2026-12-01。前端版本：`0.1.0-d3`。Python 包保持 `knowledge-ykforward[api]==0.1.0`。

状态：D3 开发与 Linux 本地验收完成。代码在 `aime/d1-workbench-entry` 本地提交，尚未推送；D3 的 macOS／Windows 流水线及 GitHub Pages 更新尚未执行。D2 历史记录保持原样。

## 本日范围与实现

计划范围为真实来源／文档列表接口、公开样例快照适配、分页、空态与资料库展示。验收目标为真实列表可读、无资料可识别、资料库身份明确。

资料库入口为 `#library?mode=sample` 与 `#library?mode=live`。来源链接筛选对应文档版本，页大小与 offset 保存到 hash，刷新／后退可恢复。列表显示历史版本，版本是否可检索仍取决于生命周期与查询时点。

公开样例直接适配 `demo/snapshot.json`，包含 2 个来源、4 个文档版本；可展开文档 ID、SHA-256 与真实样例原文。本机列表展示绑定路径、资料库标识、来源／版本数，可进入已有生命周期版本详情。

本机运行时新增认证 GET 接口：

```text
/v1/workbench/library/sources?limit=20&offset=0
/v1/workbench/library/documents?limit=20&offset=0&source_id=<UUID>
```

数据库在启动时绑定，浏览器不接受数据库路径。服务用 SQLite `mode=ro` 与 `query_only=ON`，仅打开已准备的 0.1.0 库，启动不建表、不迁移、不回填 FTS。COUNT 与当前页在同一读取事务内取得；文件身份变化后返回 409，要求重启。身份基于绑定路径与文件标识，用于区分当前绑定，不是可跨机器迁移的业务 ID。

代理复用已有同源、GET、参数、超时与错误过滤边界，凭据由服务端注入，最大列表响应 1 MiB。列表返回展示字段，URL 不展示凭据、查询参数或 fragment，不返回正文与任意 metadata。公开构建禁用本机路由及代理。切换模式或重新读取时旧结果立即消失，晚到的请求不能写回新模式。

空库与越界空页都有提示；未配置、认证失败、原包缺少列表接口、换库、异常响应与暂时失败均提供明确提示或重试入口。仅启动原包 API 不具备这两个工作台扩展路由。

## 实际验收

| 检查 | 结果 | 范围 |
| --- | --- | --- |
| `pnpm verify` | 589 项通过、2 项跳过 | 类型、代理、生成契约、前端与生产构建 |
| `pnpm verify:preview` | 94 项通过 | 公开路由交互、静态构建、17 个产物、固定 replay 数据 |
| Python SQLite 专项 | 8 项通过 | 真实导入版本、25 来源分页、只读、认证、参数、空库、换库、缺库与 schema |
| 系统 Python 运行时 | 通过 | Linux x64，Python 3.11.15，Node 22.23.4 |
| PyInstaller 小样 | 构建与运行通过 | Linux x64，隔离 PATH 不含系统 Python，`frozen: true` |
| 工作流静态检查 | 通过 | 运行时与 Pages 工作流 |
| 本机资料库视觉检查 | 通过 | 列表与资源正常，无明显溢出或控制台错误 |
| 临时公开站点交互 | 通过 | 来源筛选、每页 2 条、翻页／后退／刷新、版本信息与原文展开、本机深链接阻断 |
| 部署 HTTP 内容 | 通过 | 17 个文件逐字节与静态构建一致，含 JS、CSS、字体与 replay 数据 |

真实运行时验收同时检查健康、管理、零预算 lexical 上下文、列表与过滤、绑定身份、读取前后数据库 SHA-256 不变、写入／跨来源／任意数据库参数拒绝、重复启动、停止和原端口复用。

临时站点为 <https://55ee54067a0f.aime-app.bytedance.net/#library?mode=sample>，由云端浏览器检查。筛选 deployment-guide 来源得到 3 个版本；每页 2 条时下一页为第 3 个版本，后退和刷新回到筛选的第一页。展开可读取版本标识与快照原文。本机模式深链接显示“此入口不在预览范围”，没有资料表格。

自动网络检查仍为 `inconclusive / no_network_requests_observed`，请求缓存为空，不计为通过。页面 Performance 记录可见同源 JS、CSS 与两份字体，未观察到本机 API 请求；这一观察不替代完整网络抓取。独立 HTTP 内容核对与前端无网络调用断言分别提供补充证据。

持久摘要见 [d3-verification.json](d3-verification.json)。原始运行记录位于被 Git 忽略的 `verification/d3-linux-x64-python.json`、`verification/d3-linux-x64-frozen.json` 与 `verification/d3-preview-http.json`，可按 README 命令重新生成。

## 交付状态与下一日

D3 的 macOS／Windows CI 已加入相同列表与起停检查，尚未远端运行。D2 三平台成功记录仅属于 D2，不作为 D3 实测结论。当前 PyInstaller 输出仍为运行时小样，不包含桌面安装、签名、公证或升级验收。

本轮未推送、合并、更新 GitHub Pages 或发布 npm／PyPI 包。GitHub Pages 仍为 D2；临时静态站点仅用于 D3 验收。结束时已停止本轮开发服务并释放浏览器会话。

D4 接续单文件导入：选择文件、展示导入状态与结果，再刷新 D3 资料库列表。写入入口、失败提示和公开样例导入演示按 D4 范围开发。
