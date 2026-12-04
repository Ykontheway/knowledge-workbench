# D6 知识检索验收

执行日期：2026-12-04。版本：`0.1.0-d6`。Python 固定 `knowledge-ykforward[api]==0.1.0`。

状态：D6 已于 2026-12-04 推送开发分支，功能与验证源码为 `03f19909a26429574a961a6f9146be806d87a7c1`。三平台运行时与公开 Pages 均通过本次验证，main 保持 D1 基线。

## 计划与实现

原 D6 为“知识检索”：本机真实 lexical / active、在线预置样例回放、加载和无结果状态。验收要求为样例可命中，失败可与真正无匹配区分。

新增 `#search?mode=live|sample`，默认 sample。`pnpm dev:local` 默认只读启动即可真实检索，不需开启导入。绑定启动时的资料库，调用原包 `KnowledgeLibrary.search`，固定 `mode=LEXICAL, include_stale=False, top_k=5`。查询只接受 1—2000 Unicode 字符的单行文字，不接受 vector、历史、来源范围或任意数据库参数。

结果展示来源、段落标题路径、最多 1200 字符的原文摘录、当前生效标签、文档 ID、知识单元 ID、checksum 与原字符范围。超长段落明确标记截断，跳转来源文档版本列表；D7 再提供完整证据详情。前端不把查询放入 URL、localStorage 或日志。

查询期间显示加载状态，可以取消。超时、资料库身份变化、认证／响应错误显示查询未完成；只有服务成功返回空 hits 才显示无匹配。AbortController 与请求代次校验阻止取消或切模式后的晚到结果覆盖。

## 接口与边界

`POST /v1/workbench/search` 只接受 `{"query":"关键词"}`，要求 JSON Content-Type、`X-Knowledge-Intent: knowledge-search`、启动绑定的 `X-Knowledge-Library`、读凭据与固定 Origin。同源代理注入读凭据，不透传浏览器 cookie、authorization 或上游 set-cookie。请求最多 8192 字节、响应最多 64 KiB，代理读取 5 秒、上游超时 10 秒，前端 15 秒兜底。后端检索前后检查库身份，仅投影有限字段。

后端直接请求拒绝重复 JSON 字段；代理对 JSON.parse 得到的唯一 query 重新编码后转发，原始重复 query 字段采用最后一项，但不能夹带任何额外控制字段。检索只读，不改变原文、版本或核心 schema。

公开预览仅选择四条预置查询，没有个人查询 input、文件 input 或本机请求。`scripts/generate-search-sample.py` 使用 0.1.0 的 `build_demo/export_demo` 创建隔离样例库，校验完整快照与 `demo/snapshot.json` 一致，在快照时点执行真实检索；只替换公开 locator 与库身份，保留真实分值、摘录和版本关系。fixture 带快照 SHA-256，`--check` 可核对重生成结果。

| 预置查询 | 实际命中数 |
| --- | --- |
| 健康检查 | 2 |
| 回滚 | 2 |
| order-service | 1 |
| 无匹配演示ZXQ928 | 0 |

## 本地验证

| 检查 | 结果 |
| --- | --- |
| 全量前端、类型、契约与生产构建 | 627 项通过，2 项上游实机测试跳过 |
| 公开预览 | 98 项通过，17 个静态产物检查通过 |
| 检索页面、公开模式及代理专项 | 16 项通过 |
| Python 全量 | 39 项通过：D3 8、D4 10、D5 13、D6 8 |
| 样例重生成 | 通过，4 查询命中数 2、2、1、0 |
| Linux x64 系统 Python | 通过，实际 D6 检索、空结果、控制拒绝、只读与库绑定 |
| Linux x64 打包运行时 | 通过，D6 新构建、隔离 PATH、真实检索、起停与端口关闭 |
| Linux 归档小样 | 通过，保留权限与符号链接，非桌面安装包 |
| 云端浏览器真实交互 | 通过，当前版本命中、旧版无命中、来源版本跳转、加载、超时、取消 |
| 本机页面初始视觉与资源 | 通过，无明显溢出、重叠或缺失，控制台无错误 |
| D6 远端三平台 | 通过，每平台 39 项 Python 测试、系统／打包运行时，共 6 份运行记录 |
| D6 公开 Pages | 发布通过，四条查询与来源版本跳转通过，本机深链接被阻断 |
| 公开站点 HTTP | 17 个文件均 HTTP 200，与 D6 构建逐字节一致 |
| 公开站点视觉 | 无明显缺陷，控制台无错误；自动网络检查两次仍 inconclusive |

Python 专项验证实际 lexical 命中、无匹配、旧 head 排除、只读校验、库身份替换、非法参数、认证与检索异常不能伪装空命中。前端与代理覆盖有限响应校验、资料库绑定、请求限制、预览不调用本机、取消和模式切换后的晚到结果。

## 真实浏览器过程

云端浏览器访问 `http://127.0.0.1:5186/#search?mode=live`，只使用隔离测试库。先导入含 `d6oldmarker` 的中文 Markdown，再更新同一文件导入 `d6currentmarker`。库有 1 个来源、2 个版本。

查询 `d6currentmarker` 命中 1 条，文档 ID 为 `ffae38d7-b59e-4239-89ef-42e0afea3d7e`，checksum 为 `4c8fe37f98b2a077dc6327f445e48530fb031c62b61caa814fd3f725ab1020fc`。来源链接进入带 source 筛选的 D3 列表，展示 2 个版本。查询 `d6oldmarker` 成功返回 0 条，历史版本仍保留在列表。

暂停本轮创建的测试 API 进程后提交查询，页面先显示加载，超时后显示“查询未完成，请检查本机服务后重试。此状态不能判定为无结果。”，无结果区域不存在。再次提交并点击查询区“取消查询”，恢复 API 后页面仍显示取消，晚到结果未出现。已正常停止本轮开发服务；未使用用户个人资料。

## 体验与后续

公开入口：[D6 知识检索样例](https://ykontheway.github.io/knowledge-workbench/#search?mode=sample)。云端浏览器实际检查四条预置查询，命中数依次为 2、2、1、0；来源链接进入 3 个版本的样例列表。`#search?mode=live` 显示预览阻断，页面无个人 input；Performance 记录只见同源 JS、CSS、字体与 favicon。自动初始网络检查两次均返回 `inconclusive / no_network_requests_observed`，不作为完整网络验收通过的依据。

[三平台运行时流水线](https://github.com/Ykontheway/knowledge-workbench/actions/runs/47261308731) 与 [Pages 发布流水线](https://github.com/Ykontheway/knowledge-workbench/actions/runs/47261308648) 均成功，源码为 `03f1990`。已读取 Linux x64、macOS arm64、Windows x64 的全部六份 D6 运行时 JSON，确认版本 `0.1.0-d6`、21 项运行检查和系统／打包模式；日志确认每平台 39 项 Python 测试通过，Linux 重生成样例通过。CI 未安装 MCP 可选依赖，不据此宣称 AI 客户端接入通过。完整记录见 [d6-verification.json](d6-verification.json)。

当前为词法检索，匹配与排序继承原包，不等于语义理解。最多返回 5 个当前生效段落，段落可能截断；完整证据详情安排在 D7。三平台 CI 验证运行器上的系统与打包程序，不代替最低 OS、桌面安装、签名、公证、原生文件选择或 AI 客户端接入验收。
