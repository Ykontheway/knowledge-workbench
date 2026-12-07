# D7 完整证据与版本核对验收

执行日期：2026-12-07。版本：`0.1.0-d7`。Python 固定 `knowledge-ykforward[api]==0.1.0`。

状态：本地开发与 Linux 验收完成，临时公开预览已部署并完成核心交互和静态文件核对；本轮尚未推送 GitHub。正式 Pages 仍为 D6，main 保持 D1 基线。

## 计划与实现

D7 补齐“检索→证据→来源版本”体验。本机和公开样例的检索命中均可点击“查看完整证据”，进入独立 hash 页面。引用固定资料库、知识单元、文档 ID 与 checksum，刷新仍读取同一版本。这里的完整原文是知识单元保存的完整段落，整篇文档详情在 D8 开发。

页面显示完整文本、Unicode code point 范围（结束位置不含）、段落 SHA-256、文档 checksum、来源／文档／知识单元／跨版本线索 ID、导入时间与真实 revision ID。段落状态取自读取时点，旧证据仍可核对，但不会因此重新参与当前检索。

后端复用原包 `ManagementService.evidence`，核对历史完整性，再以只读连接读取来源和文档元数据。前端严格验证响应身份、字符范围、版本锚点，并通过 Web Crypto 重新计算文本 hash。正文使用 React 文本节点展示，不执行原文 HTML。切换引用或模式阻止旧响应覆盖新页面；加载、读取失败与手动重试分别显示。

## 接口与边界

```text
#evidence/<unit UUID>?mode=sample|live&document=<UUID>&checksum=<SHA256>&library=<库ID>
GET /v1/workbench/evidence/<unit UUID>?document_id=<UUID>&checksum=<SHA256>&library_id=<库ID>
```

默认只读启动可用，无需导入权限。GET 只接受三个唯一参数和空正文，拒绝额外控制；同源代理注入读凭据，不透传浏览器凭据与 cookie。前后核对启动时数据库身份，文档／checksum 或库绑定变化返回 409，不自动改读 latest，也不使用当前源文件替代历史内容。

响应上限 2 MiB。超过上限返回失败，不截断正文后宣称完整。锚点损坏、证据不可用和授权问题按错误显示，不泄露正文或凭据。使用 HTTPS 或 loopback 等支持 Web Crypto 的环境。上游没有工作台扩展路由，仅连接原包 API 无法使用本页真实证据读取。

## 公开样例

四条 D6 预置查询命中 2、2、1、0 条，共四个独立知识单元。`scripts/generate-evidence-sample.py` 使用原包 0.1.0 的隔离 demo 库和 `ManagementService.evidence` 生成四个证据包，保留真实 revision UUID；不从快照展示的数字版本编造锚点。`--check` 校验可复现性，Linux CI 已加入该检查。

公开页面不接受个人查询或文件，不调用本机证据接口，live 证据深链接被阻断。预览仅部署 `web/dist-preview/`，数据库、凭据、日志与打包运行时不进入站点。

## 本地验证

| 检查 | 结果 |
| --- | --- |
| 全量前端、类型、契约和生产构建 | 641 项通过，2 项上游实机测试跳过 |
| 公开预览 | 101 项通过，17 个静态文件检查通过 |
| D7 详情、公开模式与代理专项 | 14 项通过 |
| Python 全量 | 47 项通过：D3 8、D4 10、D5 13、D6 8、D7 8 |
| 样例重生成 | 4 个证据包可复现，均有真实版本锚点 |
| Linux x64 系统 Python | 24 项运行检查通过 |
| Linux x64 打包运行时 | D7 新构建、隔离 PATH、24 项运行检查通过 |
| Linux 归档小样 | 通过，保留权限与符号链接，非桌面安装包 |
| 云端浏览器本机交互 | 完整长段落、历史版本、错 checksum、超时与重试通过 |
| 本机页面视觉 | 无明显溢出、重叠或缺失，控制台无错误 |
| 临时预览核心交互 | 4 个完整证据包、来源版本跳转、hash 刷新与本机入口阻断通过 |
| 临时预览 HTTP | 17 个部署文件均 HTTP 200，与构建逐字节一致 |
| 子路径刷新 | 本机静态服务器 `/knowledge-workbench/` 下实际刷新通过 |
| 临时预览视觉 | 当前视图无明显缺陷，控制台无错误；自动网络检查重试后仍 inconclusive |
| D7 macOS／Windows | 未执行本轮 CI，待推送后验证 |
| D7 正式 Pages | 本轮未更新，仍为 D6 |

运行检查保留 D3—D6 真实导入、检索、任务记录、只读、起停和端口关闭，新增 D7 完整证据、Unicode 范围、内容 hash、版本锚点及库／错版本拒绝。Python 测试覆盖历史读取、篡改、绑定、参数／方法／认证、响应大小和只读边界；前端与代理覆盖完整性、响应限制、超时、引用切换、公开模式阻断。

原有生产 bundle 大小警告和 Vite 配置导入提醒不影响本轮检查通过，未在 D7 扩大重构范围。

## 真实浏览器过程

云端浏览器访问隔离库的 `http://127.0.0.1:5187/#search?mode=live`。先导入含中文、emoji、`d7oldmarker` 和长段落的 Markdown，检索摘录只显示前 1200 code points，证据详情显示完整 1792 code points。

知识单元为 `63262137-b374-4e9e-a9c7-f1fc3b9b9361`，文档为 `37a57d49-dccf-4f6e-bc1f-dddc95ea11eb`，该段落和文档的 SHA-256 为 `9a72fcb5c66b1a3b41e9c66eb946f88b556311b84b6e830739d09baa6d2f4456`。版本锚点为 `4764fed5-3f57-4c32-9939-1836afd9c9c5`。

同一文件更新为 `d7newmarker` 后再导入，原引用重新核对仍显示 1792 字符旧段落，包含旧标记且不包含新标记，状态“已替代”。来源链接进入两个版本的列表。将引用 checksum 改为全零后显示“资料库或版本引用不匹配”，不显示全文。暂停本轮 API 后读取超时显示“证据读取未完成”；恢复 API 后手动重试回到同一旧段落。

开发服务已正常停止，8147／5187 端口关闭。测试只使用隔离合成资料。

## 体验与后续

[打开 D7 临时检索与证据样例](https://3ca17a23b9a8.aime-app.bytedance.net/#search?mode=sample)。选择“健康检查”并点击“查看预置检索结果”，再打开“查看完整证据”和“查看来源文档版本”。云端浏览器确认此来源有三个版本，四个独立证据包的完整文本、hash、文档 ID、checksum 和 revision ID 均与生成样例一致。公开证据 hash 实际刷新后仍显示同一段落；live 证据深链接显示预览范围提示，无正文和个人输入。浏览器 Performance 只观察到同源资源，不作为完整网络抓包结论。

17 个部署文件均 HTTP 200，内容与源码提交 `831a7f946f8a5d0ffb81d2bc7cd589fe723cdddb` 对应构建逐字节一致。当前视图的视觉检查未见明显溢出／重叠／缺失，控制台为空；自动网络检查与重试均返回 `inconclusive / no_network_requests_observed`，保留这一限制。未验证独立窄屏视口。

额外将相同静态构建放在本机 HTTP 服务的 `/knowledge-workbench/` 子路径下，实际刷新后正文、引用与相对资源地址正常；测试静态服务器已停止，4187 端口关闭。该检查不代表 D7 正式 Pages 已更新。正式 D6 入口仍为 `https://ykontheway.github.io/knowledge-workbench/#search?mode=sample`。

D7 本次只开发，不推送 GitHub、更新正式 Pages、合并 main 或发行包。完整记录见 [d7-verification.json](d7-verification.json)。后续推送时运行 D7 三平台 CI 和 Pages 验收，不借用 D6 通过记录。最低 OS、桌面安装、签名／公证、原生文件选择和 AI 客户端接入仍按后续任务推进。
