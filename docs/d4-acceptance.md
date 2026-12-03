# D4 单文件导入验收

执行日期：2026-12-02。前端版本：`0.1.0-d4`。Python 包固定为 `knowledge-ykforward[api]==0.1.0`。

状态：D4 已于 2026-12-03 推送，Linux x64、macOS arm64、Windows x64 的系统与打包运行时验证全部通过，GitHub Pages 已更新为 D4。main 仍为 D1 基线。D4 使用独立的实际验证记录，D3 历史记录保持原样。

## 范围与使用

原计划 D4 为单文件导入：增加上传与导入服务，首版 Markdown／TXT，显示格式和结果；中文及空格文件名可导入，结果可查询。持久任务状态、重复策略选择和失败项重试属于 D5。

完成根目录 README 的前端与 Python 安装后，运行 `pnpm dev:local --enable-import`，打开 `#import?mode=live`。核对目标库路径与标识，选择文件，点击“开始导入”；成功后展示文档 ID、SHA-256、知识单元数与更新后的库数量，再进入 D3 对应来源的版本列表。Windows 使用同一参数，先按 README 设置 Python 路径。

格式支持 `.md`、`.markdown`、`.txt`，最多 1 MiB，UTF-8（含 BOM），允许 CRLF。文件名做 NFC 归一化，最多 240 UTF-8 字节，拒绝路径、非法字符、Windows 保留名称与非支持格式。空白、NUL 和非 UTF-8 文件被拒绝。

原文保存在 `<数据库文件名>.workbench-imports/<文件名SHA256>/<原文件名>`，临时文件关闭后 `os.replace`，同名上传维持稳定来源路径。数据库备份或迁移应保留原文目录。版本结果来自上游：相同内容读取已有版本，变化内容创建版本，再上传旧内容可能恢复旧版本。没有 D5 的用户可选重复策略。

## 写入边界

服务默认导入关闭。显式启动时生成独立写密钥与固定 Origin，仅经进程环境传递。列表仍使用只读引擎，导入使用独立 `mode=rw` 引擎；数据库必须已准备，启动不建表、不迁移。

GET `/v1/workbench/imports/capabilities` 使用读凭据；POST `/v1/workbench/imports?filename=<URL编码文件名>` 使用 raw `application/octet-stream`，需要写凭据、同源 Origin、`X-Knowledge-Intent: single-file-import` 与绑定资料库 ID。代理不接受浏览器凭据或数据库路径，服务端注入密钥。未知／重复参数和重复关键 headers 会被拒绝，上传流式限制 1 MiB、读取超时 15 秒，代理响应最多 16 KiB。

导入由单进程锁串行处理；忙或资料库身份变化返回 409。清理临时文件失败时仍释放锁。上游导入包含多次事务，异常可能已有写入，返回“结果尚未确认”，不承诺整个导入完全回滚。浏览器没有自动写重试，切换模式取消请求并阻止晚到结果覆盖；取消请求也不保证撤销服务器写入。

`#import?mode=sample` 仅从公开快照选择固定文件并展示已有版本，没有个人文件 input、上传请求或数据库写入；公开构建阻断 `mode=live`。

## 实际检查

| 检查 | 结果 | 范围 |
| --- | --- | --- |
| `pnpm verify` | 605 项通过，2 项跳过 | 类型、代理、生成契约、完整前端测试与构建 |
| `pnpm verify:preview` | 95 项通过 | 样例路由与交互、静态构建、17 个产物、replay 数据无漂移 |
| Python D3＋D4 专项 | 18 项通过 | D3 8 项，D4 10 项 |
| Linux 系统 Python | 通过 | Python 3.11.15、Node 22.23.4，真实上传、查询、默认关闭、起停 |
| Linux PyInstaller | 构建与运行通过 | 实际 D4 打包程序，隔离 PATH 不含系统 Python，`frozen: true` |
| 本机页面视觉 | 通过 | 中文、长路径、目标库、文件选择与操作布局，初始资源检查通过 |
| 浏览器提交与查询 | 通过 | 浏览器内合成 File，真实 POST、确认 ID／checksum、进入来源列表 |
| 原生文件选择 | 未确认 | 云端上传路径未进入 FileList，不能计为原生选择通过 |
| macOS／Windows D4 | 通过 | GitHub 运行器系统 Python、18 项 SQLite／导入专项与打包程序 |

Python 专项覆盖真实导入与 lexical 可检索、重复／新版本／恢复旧版、UTF-8 BOM 与 CRLF、非法输入不写库、独立凭据、同源、身份、默认关闭、参数、忙／换库、chunked 超量和清理失败释放锁。运行时检查保留 D3 只读 hash、端口占用与起停，并增加 `--enable-import` 实际上传和不带参数重启后 POST 403。

云端浏览器访问 `http://127.0.0.1:5184/#import?mode=live`，使用独立合成库。文件路径选择返回后 FileList 为空，页面未选中文件；不把该操作计为通过。随后在浏览器内构造 72 字节 `D4 中文 空格.md`，经页面正常提交，服务确认 1 个知识单元，库数量从 1 来源／1 版本更新为 2 来源／2 版本。文档 ID `6669fdc7-45d4-443c-8f33-b7c53cc4ac65`，SHA-256 `328320134c2d261b2fd1b6b101b3c73a96cee6c983a7fde5c893f2154a042e20`；来源筛选列表显示相同 ID 和 checksum。

浏览器网络缓存未返回有 URL 的请求记录，不能据此判定网络检查通过。实际提交结果、数据库测试与代理测试提供独立证据。

## 临时公开样例

本地功能提交为 `d247401`，提交后部署 `web/dist-preview/`，临时入口为 <https://eeb0c62914b1.aime-app.bytedance.net/#import?mode=sample>。仅部署固定公开样例，没有本机数据库或凭据；GitHub Pages 保持 D3。

云端浏览器实际选择 `deployment-guide.md`，点击“查看样例导入结果”，页面展示已有版本 `f3e4fc81-945f-5349-a248-feda43839c62` 与 9 个知识单元。进入来源文档列表可见 3 个历史版本，首项的 ID 和 checksum 与结果一致。`#import?mode=live` 显示“此入口不在预览范围”，没有个人文件 input。

部署后视觉分析未发现中文、卡片、按钮或布局问题，控制台为空。初始自动网络检查以及重试仍返回 `inconclusive / no_network_requests_observed`，不计为完整通过。独立 HTTP 检查确认全部 17 个文件与构建逐字节一致，包含 JS、CSS、字体和 replay 数据；浏览器 Performance 只观察到同源 JS、CSS 和两份字体，未观察到本机 API。这些证据不替代完整网络抓取。

运行证据摘要见 [d4-verification.json](d4-verification.json)，原始日志与系统／打包运行记录保留在 Git 忽略的 `verification/`，可按 README 重新生成。

## D4 推送与 Pages

功能与临时验收提交 `9d6e312384c79940f019a4cf86005bf0df6e4e52` 已推送到 `aime/d1-workbench-entry`。运行时流水线 [47024185522](https://github.com/Ykontheway/knowledge-workbench/actions/runs/47024185522) 和 Pages 流水线 [47024185465](https://github.com/Ykontheway/knowledge-workbench/actions/runs/47024185465) 均为 success。

六份实际运行时记录已读取并回填 `d4-verification.json`。Linux x64 使用 Python 3.11.18，macOS arm64 和 Windows x64 使用 Python 3.11.9，Node 均为 22.23.4；各平台系统与 frozen 验证均通过，SQLite／导入专项每平台 18 项通过。运行器没有安装 MCP 可选依赖，诊断正确显示 missing；D4 验收不包含 AI 客户端或 MCP 接入。

公开入口为 <https://ykontheway.github.io/knowledge-workbench/#import?mode=sample>。17 个文件与 D4 静态构建逐字节一致。云端浏览器实际选择 deployment-guide、查看结果、进入 3 个来源版本列表，并确认 live 深链接被阻断且没有个人文件选择。Performance 只观察到同源资源，自动网络抓取未得到确定结果，保留限制。原生文件选择、最低 OS 和桌面安装仍未验证。

本机 GitHub 登录仅用于推送与读取流水线记录，没有安装开发工具或改变用户 Mac 上的项目。

## 交付与后续

D4 不发布 Python／npm 包，不合并 main。桌面安装、签名、公证和升级仍属于后续工单；当前打包输出是需要 Node 启动器的运行时小样。

本轮独立验收开发服务已停止，5184 与 8144 两个端口均确认关闭；云端浏览器验收结束后释放会话。本轮未修改用户 Mac。

D5 接续导入状态持久化、重复策略与失败项重试，结合 D4 的结果不确定语义，先核对再重试。AI 客户端接入按原计划后续开发。
