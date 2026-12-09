# D8 文档详情验收

执行日期：2026-12-09。版本 `0.1.0-d8`，Python 固定 `knowledge-ykforward[api]==0.1.0`。

D8 已完成并与 D7 两笔提交一起推送到 `aime/d1-workbench-entry`。功能与流水线源码为 `5d789543635a982b381bf012666009600a08e65b`，三平台与正式 Pages 验收通过。main 保持 D1 基线，不合并或发行包。

## 交付范围

D8 对应原计划“文档详情”：资料列表能进入详情，展示内容、元数据与来源，版本可核对。新增 `#document/<UUID>?mode=sample|live&checksum=<SHA256>&library=<库ID>`；资料列表和 D7 证据页均可进入。显示文档 ID、全文 checksum、格式、导入时间、知识单元数量、文档位置和来源 ID／类型／位置／版本数量。

元数据映射原包 `ManagementService.document`，补足原接口没有的来源与正文。原包没有在 documents 表中保存整篇原文；工作台按已保存知识单元的顺序和 Unicode code point 范围拼接，校验完整内容的 SHA-256。只有结果等于文档 checksum 才显示全文。前端再次计算 hash，文本节点展示，不执行 HTML 或脚本。

部分 TXT 尾部空白未被知识单元保存、段落缺失或内容篡改时，详情仍显示元数据，但明确提示“全文暂不可用”，不猜测缺失文本。不会读取源文件的当前内容替代旧版本。D9 再开发历史版本选择、lineage 与当前／历史证据关系。

## 接口与公开模式

`GET /v1/workbench/documents/<UUID>?checksum=<SHA256>&library_id=<库ID>` 绑定启动时资料库，默认只读启动可用，无需导入权限。只接受两个唯一参数、GET 和空正文，同源代理注入读凭据。数据库身份或文档版本不匹配拒绝读取；响应最多 2 MiB、知识单元最多 10000。超限错误不展示截断全文，错误详情不泄露正文与凭据。

页面有加载、失败与手动重试，切换引用阻止晚到结果覆盖。详情和来源列表保留固定 hash，可刷新。公开模式读取发行快照的四份文档，不接受个人输入或调用本机接口，live 文档深链接被阻断。

`scripts/verify-document-sample.py` 重建隔离 demo 库，通过真实只读接口还原四份文档，逐字核对发行快照；保留 D7 证据包可复现检查，均加入 Linux CI。

## 已完成检查

| 检查 | 结果 |
| --- | --- |
| 前端完整、类型、契约与构建 | 655 项通过，2 项上游实机测试跳过 |
| 公开预览 | 103 项通过，17 个静态文件检查通过 |
| D8 页面、公开模式与代理专项 | 14 项通过 |
| Python 全量 | 55 项通过，含 D8 8 项 |
| 公开文档还原 | 4 份全文与快照一致 |
| Linux 系统／新构建打包程序 | 各 26 项运行检查通过 |
| 云端浏览器真实文档 | 列表进入详情、更新后的旧全文、来源版本列表与错 checksum 拒绝通过 |
| 本轮三平台 CI | 每平台 55 项 Python 测试、系统／打包运行时各 26 项检查通过，共六份记录 |
| 正式 Pages 核心交互 | 4 份文档、4 个证据包、列表入口、来源、hash 刷新与本机入口阻断通过 |
| 正式 Pages HTTP | 17 个文件与本地构建逐字节一致 |
| 公开页面视觉 | 当前视图无明显问题，控制台为空；自动网络检查重试后仍 inconclusive |

真实浏览器使用隔离中文 Markdown，包含 emoji 与两段正文。文档 ID `fdd6f9aa-a917-4b48-8f2f-8f823dbc5c34`，checksum `5df21bfa280ce27c9a94a5c15d488dab389ef71ff1e128fd85ed0e59bb79e0f7`。同一文件更新为新内容后，旧详情重新核对仍显示含 `d8oldmarker` 的原全文；来源列表有两个文档版本。checksum 改为全零时显示版本不匹配，正文不存在。测试服务已停止，8148／5188 端口关闭。

## 推送与后续

[打开 D8 文档与证据体验](https://ykontheway.github.io/knowledge-workbench/#library?mode=sample&tab=documents)。从文档列表打开详情，或选择预置知识检索并进入完整证据，再点击“查看完整文档”。云端浏览器核对四份文档的全文、checksum 与来源，四个证据包的正文／内容 hash／版本锚点与生成样例一致。实际刷新后保留原引用；本机文档和证据深链接均被阻断，没有个人输入。

[三平台流水线](https://github.com/Ykontheway/knowledge-workbench/actions/runs/48218516530) 与 [Pages 发布流水线](https://github.com/Ykontheway/knowledge-workbench/actions/runs/48218516481) 均成功。已读取 Linux x64、macOS arm64、Windows x64 的六份真实运行记录，版本均为 `0.1.0-d8`、每份 26 项检查；日志确认每平台 55 项 Python 测试通过。Linux CI 同时完成完整前端、预览和样例可复现检查。CI 未安装 MCP 可选依赖，不作为 AI 客户端接入验证。

全部 17 个线上文件 HTTP 200，与本地构建逐字节一致。本机静态服务器的 `/knowledge-workbench/` 子路径和正式 Pages 的实际刷新均通过。当前视图未发现明显视觉缺陷，控制台无错误；自动网络检查和重试仍返回 `inconclusive / no_network_requests_observed`，不作为完整网络抓包验收。测试静态服务已停止，4188 端口关闭。

D7 已随本轮推送和 D8 CI 一起验证，未运行独立的 D7 版本 CI。完整记录见 [d8-verification.json](d8-verification.json)。最低 OS、桌面安装、签名、公证、AI 客户端与独立窄屏视口不在本轮通过范围。
