# D3 资料库浏览验收

执行日期：2026-12-01。前端版本：`0.1.0-d3`。Python 包保持 `knowledge-ykforward[api]==0.1.0`。

状态：D3 已推送到 `aime/d1-workbench-entry`，Linux x64、macOS arm64 与 Windows x64 的系统 Python、SQLite 专项与打包运行时验证全部通过，GitHub Pages 已更新。尚未合并 main。D2 历史记录保持原样。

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

## 远端验证与公开 Pages

首次推送提交为 `4e7826486a709c154ade7a0e932f901a6b6fe233`。运行时首轮发现 macOS `/var` 符号链接和 Windows 临时目录短文件名使 Node 与 Python 路径表示不同；验证改为比较真实路径。测试文件名按平台保留合法的 URI 编码字符。后续 Windows 运行在测试清理阶段发现 SQLite 连接未显式关闭，写入拒绝测试增加 `closing`，再重新执行三平台验证。

最终运行时流水线 [46596981920](https://github.com/Ykontheway/knowledge-workbench/actions/runs/46596981920) 为 success，验证提交为 `7dbbd4f4795012e07f5720132a1bbc41f9545d3c`。各平台均完成真实导入、来源与文档列表、只读与身份检查、起停及隔离 PATH 下的打包运行时验证：

| 实际运行器 | Node | Python | SQLite 专项 | 系统运行时 | 打包运行时 |
| --- | --- | --- | --- | --- | --- |
| Linux x64 | 22.23.4 | 3.11.18 | 8 项通过 | 通过 | 通过 |
| macOS arm64 | 22.23.4 | 3.11.9 | 8 项通过 | 通过 | 通过 |
| Windows x64 | 22.23.4 | 3.11.9 | 8 项通过 | 通过 | 通过 |

六份实际运行记录已从最终 CI artifact 读取并回填 `d3-verification.json`。这些结果来自 GitHub 运行器，用户 Mac 上的开发工具链未做安装或升级；未验证 Intel Mac 或目标最低系统版本。打包产物仍是运行时小样，未验收桌面安装、签名、公证或升级。

Pages 流水线 [46596202701](https://github.com/Ykontheway/knowledge-workbench/actions/runs/46596202701) 为 success，部署提交为 `4e7826486a709c154ade7a0e932f901a6b6fe233`；后续修复只涉及运行时测试与文档，公开前端产物相同。公开入口为 [D3 资料库样例](https://ykontheway.github.io/knowledge-workbench/#library?mode=sample)。

部署的 17 个文件已与 D3 静态构建逐字节核对，含 JS、CSS、字体与回放资源。云端浏览器实际检查每页 2 条、下一页展示第 3—4 项、样例版本信息与原文展开；本机模式深链接显示阻断提示且无资料表格。Performance 记录只观察到同源资源，未观察到本机 API 请求；仍不把这一观察记作完整网络抓取通过。

## 交付状态与下一日

D3 使用上述独立的三平台记录；D2 三平台记录保持为历史证据。当前 PyInstaller 输出仍为运行时小样，不包含桌面安装、签名、公证或升级验收。

D3 推送与自动 Pages 更新已完成，尚未合并 main，未发布 npm／PyPI 包。临时静态站点保留为早期验收记录，公开体验使用 GitHub Pages。开发服务已停止，浏览器会话已释放。

D4 接续单文件导入：选择文件、展示导入状态与结果，再刷新 D3 资料库列表。写入入口、失败提示和公开样例导入演示按 D4 范围开发。
