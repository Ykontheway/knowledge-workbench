# Knowledge Workbench · 知识工作台

配合 `knowledge-ykforward==0.1.0` 使用的 React 工作台，当前版本为 `0.1.0-alpha.1`。

D22—D28 增加一致性备份与恢复、版本和手动升级、诊断导出、首次引导、跨平台快捷键及原生安装候选流程。Mac arm64 已完成原生构建、ZIP 安装直启和 21 项应用检查；Windows x64／Intel Mac 的新原生流水线与真实交互验收待执行。详情见 [七任务验收](docs/d22-d28-acceptance.md) 和 [Alpha 安装升级说明](docs/alpha-install-upgrade.md)。GitHub Release 尚未发行，Pages 更新需推送后执行。

本轮临时样例预览：[打开新版工作台](https://9de676ea608b.aime-app.bytedance.net/#home)。本地浏览器已验证引导、检索、证据与任务交接，17 个线上静态文件与构建一致；此链接与现有 GitHub Pages 部署分别记录。

前端作为独立 GitHub 项目维护，Python 核心继续来自 [Knowledge](https://github.com/Ykontheway/knowledge)。`knowledge-ykforward==0.1.0` 已于 2026-11-25 发布，本项目直接安装该版本。项目关系与接续说明见 [docs/project-boundary.md](docs/project-boundary.md)，本轮增量见 [CHANGELOG.md](CHANGELOG.md)。


D18—D21 临时公开预览：[桌面与稳定 MCP 向导](https://05713a070c8e.aime-app.bytedance.net/#tools?mode=sample)。网页仅演示；实际桌面需从源码运行，当前增量尚未推送，正式 GitHub Pages 保留上轮版本。

D18—D21 增加 Electron 生产桌面、本机原生文件选择与拖拽、后台服务起停与故障恢复、独立稳定 MCP 入口。桌面默认只读，可在连接页显式开启本次服务的导入与任务保存。启动、路径策略与平台验收见 [桌面工作台说明](docs/desktop-workbench.md) 和 [四任务验收](docs/d18-d21-acceptance.md)。

D1 增加统一入口、服务连接状态和本机开发启动脚本。快照、回放、证据与版本页面复用上游发行源码，来源与修改记录见 [NOTICE](NOTICE)。

D2 增加运行环境诊断、实际词法上下文能力检查、Python 打包小样、三平台验证与 Pages 样例试发布流水线。实际运行结果与剩余限制见 [docs/d2-acceptance.md](docs/d2-acceptance.md)。

D3 增加资料库浏览：真实来源与文档版本列表、来源筛选、分页、空态和固定样例原文。实际验收与平台限制见 [docs/d3-acceptance.md](docs/d3-acceptance.md)。

D4 增加单文件导入：选择 Markdown／TXT、显示格式和大小、提交到绑定资料库、展示服务确认的文档 ID、SHA-256 与知识单元数量，再进入来源文档列表。实际验收与限制见 [docs/d4-acceptance.md](docs/d4-acceptance.md)。

D5 增加服务端导入记录、重复策略与单项重试。记录在服务重启后保留，相同请求和同一次重试的重放不重复调用导入；结果不确定时先核对资料库。验收与演示步骤见 [docs/d5-acceptance.md](docs/d5-acceptance.md)。

D6 增加知识检索：本机查询当前生效段落，公开预览选择四条预置查询回放。显示来源、版本与摘录，区分加载、取消、失败和无匹配。验收见 [docs/d6-acceptance.md](docs/d6-acceptance.md)。

D7 增加独立证据详情：从检索命中打开完整段落，核对文档版本、内容 SHA-256 与真实版本锚点；资料更新后，原引用仍读取原版本。验收见 [docs/d7-acceptance.md](docs/d7-acceptance.md)。

D8 增加文档详情：资料列表与证据页可打开完整文档，核对来源、文档元数据与全文 checksum。验收见 [docs/d8-acceptance.md](docs/d8-acceptance.md)。

D9 增加历史版本浏览：文档页可选择版本并打开各段落证据，证据页可沿 lineage 查看跨版本记录。当前版本按发布记录确定，支持回退后的较早版本成为当前版本。验收见 [docs/d9-acceptance.md](docs/d9-acceptance.md)。

D10 增加版本差异查看：从历史版本选择基准，与当前所看版本比较，展示增删改、移动和未变记录、两侧原文与证据入口。验收见 [docs/d10-acceptance.md](docs/d10-acceptance.md)。

D11 增加上下文预览：本机复用 `KnowledgeLibrary.build_context`，展示完整上下文、选入证据与跳过原因，公开提供 16 组真实预置回放。验收见 [docs/d11-acceptance.md](docs/d11-acceptance.md)。

D13 增加任务工作台：本机持久任务文件和索引、浏览器样例保存与重置。D12 增加上下文导出：复制和下载同一份 Markdown，保留原文、引用、来源及版本；剪贴板未确认时可改用下载。验收见 [docs/d12-acceptance.md](docs/d12-acceptance.md)。

## 当前可体验的能力

- `#context?mode=sample`：预置查询和四组预算，核对完整上下文与固定版本证据。
- `#context?mode=live`：本机关键词、字符预算和证据条数设置，真实生成上下文。
- `#home`：工作台入口与样例快捷导航。
- `#connection`：真实连接与管理/词法上下文能力状态，可重新检查；展示启动时 Python、FTS5 与 MCP 依赖检测。
- `#library?mode=sample`：浏览公开快照的 2 个来源、4 个文档版本，可筛选、翻页并展开版本信息与原文。
- `#library?mode=live`：读取启动时绑定的本机资料库，展示路径、资料库标识、来源与历史文档版本，可进入已有版本详情页。
- `#import?mode=live`：导入一份本机 Markdown／TXT，服务需要以 `--enable-import` 开启。
- `#import?mode=sample`：选择包内固定文件并查看已有快照结果，不接收个人文件。
- `#search?mode=live`：在绑定本机库执行 lexical / active 检索，最多显示 5 条段落摘录。
- `#search?mode=sample`：选择“健康检查”“回滚”“order-service”或无匹配样例，查看已生成的检索结果。
- 检索结果中的“查看完整证据”：打开固定文档／知识单元／checksum 的完整段落，展示来源、版本、字符范围、内容 hash 和版本锚点，再进入来源版本列表。
- 文档列表中的“打开文档详情”：查看完整内容、来源与固定版本标识；无法还原全文时明确提示。
- 文档详情的“历史版本”和“此版本的段落”：版本选择、分页、当前／历史标识，固定原文引用。
- 证据详情的“跨版本追溯”：同一 lineage 的各版本与真实历史证据入口，区分当前过期、历史替代和历史删除状态。
- 历史版本列表中的“与所看版本比较”：固定两份文档和 checksum，展示差异计数、原文行高亮、分页、方向交换和两侧证据。
- 版本快照和只读回放：沿用包内公开合成样例，不表示实时检索结果。
- 本机只读工作台：连接真实服务后查看管理接口提供的内容。

静态预览禁用本机连接检查及真实更新入口。D5 样例增加失败项重试和重置演示，演示状态只在当前浏览器内存中变化；任务交接和 AI 客户端配置按后续工单开发。

## D9 历史版本浏览

从公开或本机文档列表打开“文档详情”，在“选择文档版本”切换原文；“此版本的段落”可直接打开完整证据，再沿“跨版本追溯”查看旧版段落。版本选择以本页十条为范围，更多记录可翻页。详情 hash 保留固定文档／checksum／资料库；刷新后仍读同一原文，历史列表分页在刷新后回到第一页。

本机需要本项目 D9 运行时，默认只读启动即可使用。接口为 `GET /v1/workbench/history/<文档UUID>?checksum=<SHA256>&library_id=<库ID>&resource=versions|units|lineage&limit=10&offset=0`，lineage 时另需 `lineage_id=<UUID>`。资料更新或回退后，可点击“核对历史”取得当前发布关系；读取不会回填日志或修改知识状态缓存。

公开样例的 41 份历史响应和 29 份完整段落证据均由隔离的 `knowledge-ykforward==0.1.0` 库真实生成。复现命令：

```sh
python scripts/generate-history-sample.py --check
python scripts/generate-evidence-sample.py --check
```

D9 已随 D11 推送，正式 GitHub Pages 已更新为 D11。[打开 D9 临时历史版本样例](https://2be3a4a731ed.aime-app.bytedance.net/#library?mode=sample&tab=documents)。从文档列表进入详情，选择历史版本或打开段落证据。4 份文档和 29 个段落证据已逐一通过云端浏览器核对，17 个线上静态文件与构建一致。实际版本选择、hash 刷新及本机深链接阻断通过；视觉无明显问题，自动网络检查重试后仍未捕获请求。

## D10 版本差异查看

打开一份文档详情，在“历史版本”中点击另一份版本的“与所看版本比较”。所点击的版本作为基准，当前所看文档作为对照。页面显示新增、修改、移动、删除和未变数量，按段落展示两侧完整原文；修改行高亮，未变内容可展开，段落证据保留真实版本引用。

“交换比较方向”互换基准与对照，同时互换对应 checksum。比较 hash 固定文档、checksum、资料库、方向与分页，支持刷新和后退；更新或回退不会改读另一个文档。缺失版本、不同来源、版本不匹配或超限时显示明确提示。

本机需要本项目 D10 运行时，默认只读启动即可使用。`GET /v1/workbench/diff/<对照文档UUID>` 只接受 `old_document_id`、`old_checksum`、`new_checksum`、`library_id`、`limit`、`offset` 六个唯一参数。直接复用发行包的 `McpReadOnlyService.compare_documents`；该 service 无需安装可选 MCP SDK。

公开样例包括 10 份真实生成的版本组合，包含反向比较和同版本比较；已知 v1→v2 的数量为新增 2、修改 1、移动 1、删除 1、未变 5，与发行快照一致。复现命令：

```sh
python scripts/generate-diff-sample.py --check
```

D10 本地开发和验收完成。[打开 D10 临时版本差异样例](https://228e270602ab.aime-app.bytedance.net/#library?mode=sample&tab=documents)。从文档列表进入 v2，在历史版本中选择 v1 比较，可定位服务端口 `8000→8080` 的修改并打开两侧证据。10 份差异组合已逐项通过云端浏览器核对，两侧原文、段落 hash、分类、数量与证据链接一致；17 个线上静态文件与构建一致。实际刷新保留比较引用，删除项旧证据跳转和本机比较深链接阻断通过。视觉无明显问题，自动网络检查重试后仍未捕获请求。D9／D10 已随 D11 推送，正式 GitHub Pages 已更新为 D11。

## D11 上下文预览

[打开正式 D11 公开样例](https://ykontheway.github.io/knowledge-workbench/#context?mode=sample)。D9—D11 已推送当前开发分支；三平台各 79 项 Python 测试和六份系统／打包运行时各 38 项检查通过。16 组回放、固定证据跳转、公开隔离和刷新已通过云端浏览器核对，17 个线上文件与本地构建一致。

从首页、侧栏或检索页进入“上下文预览”。本机版输入单行查询，设置字符预算（0—16000）和证据条数（1—5），点击“生成上下文预览”。服务固定 lexical / active，检索最多 5 个候选，完整保留包返回的 `context_text`，同时展示证据原文、来源、文档 checksum、lineage 和固定证据入口。字符预算包含引用与元数据，按 Unicode 字符计数；超预算跳过整段，不截断原文。当前没有 token 预算。

`POST /v1/workbench/context` 仅接受 `query`、`maxChars`、`maxUnits`；同源代理注入读凭据，默认只读启动可用。查询不放入 URL 或浏览器存储。参数变更、取消和模式切换清除旧结果，错误与成功无匹配分开显示。

公开版选择四条预置查询及四组预算，回放隔离测试库真实生成的 16 份上下文。生成前将测试库来源和文档位置绑定公开 URI，保留原文、文档版本与真实证据锚点；预览不接受个人查询或连接本机。复现：`python scripts/generate-context-sample.py --check`。复制与 Markdown 下载已在 D12 提供；AI 客户端接入在后续工单验收。

## D13 任务工作台

从侧栏“任务工作台”进入。支持新建、编辑、待开始／进行中／已完成、列表分页及当前页筛选。标题和正文只在编辑区传递，不进入 hash URL。

- `#tasks?mode=sample`：两项公开合成任务；编辑保存在此站点的当前浏览器 `localStorage`，刷新后可继续，支持明确确认后重置。不同站点／浏览器的记录不共享；清除站点存储会清除任务。最多 100 项、存储 1 MiB，不发送任务正文到服务，也不加入样例知识索引。存储失败保留草稿，损坏记录可以重置。
- `#tasks?mode=live`：连接本机任务库。默认只读可查看已有记录；保存和重新索引沿用 `pnpm dev:local -- --database <数据库路径> --enable-import` 的服务写权限，浏览器不持有写凭据。需使用 D13 工作台运行时；打包运行时要重新构建。

本机任务先写入 `<数据库路径>.workbench-imports/tasks/tasks.sqlite3` 的持久任务日志，再原子替换 `tasks/<任务UUID>.md`，随后通过已有导入器将同一 Markdown 保存至托管来源 `task-<任务UUID>.md` 并加入 Knowledge 索引。同一任务一直沿用稳定来源；编辑后正文和状态进入新版本，引用返回真实文档 ID、来源 ID 与 checksum。文件是生成的任务导出，直接修改文件不会自动回写日志或索引。

任务日志是编辑与恢复的依据。“已保存文件并加入索引”仅在两步均确认后显示；文件失败、索引失败、结果不确定和中断分别展示，记录正文仍可查看。网络失败不自动重发保存；先放弃当前编辑并重新读取，核对任务版本和资料库后可手动“重新索引此版本”。上游导入含多次事务，结果不确定时不能推断全部回滚。重启将未完成日志标记为待核对，不自动重新索引。

保存携带任务 UUID 与预期版本；同一保存请求重放返回持久结果，旧版本冲突拒绝覆盖。工作台写宿主持有独占锁，读写请求核对来源、凭据和当前资料库身份；保存正文上限 64 KiB、标题 160 字、正文 16000 字。重新索引固定已读取版本。当前任务的索引标识记录保存时点，其他入口修改或停用该来源后，应到资料库／知识检索核对当前状态。

接口：

```text
GET  /v1/workbench/tasks/capabilities
GET  /v1/workbench/tasks?offset=0
GET  /v1/workbench/tasks/<UUID>
POST /v1/workbench/tasks/<UUID>?revision=0
POST /v1/workbench/tasks/<UUID>/index?revision=1
```

保存 JSON 为 `{ "title": "任务标题", "body": "工作内容", "state": "todo" }`，状态可为 `todo`／`doing`／`done`。重新索引无正文。GET 通过同源代理注入读凭据；POST 只在服务授权后注入独立写凭据，绑定库和 `task-save` 意图。拒绝重复／未知参数、越界版本、路径与正文；响应上限 256 KiB。

D14—D17 临时体验：[AI 工具接入](https://7d0446185958.aime-app.bytedance.net/#tools?mode=sample) · [任务决策与交接](https://7d0446185958.aime-app.bytedance.net/#tasks?mode=sample)。云端浏览器已核对决策确认、交接待办、真实刷新恢复与原生复制；17 个线上文件与构建一致。自动网络捕获仍为 inconclusive；实际双客户端使用尚未完成。正式 [GitHub Pages](https://ykontheway.github.io/knowledge-workbench/#tools?mode=sample) 已更新到本轮前端。

隔离库已验证重启后记录保留、另一独立 `KnowledgeLibrary` 会话可检索任务。D14—D17 已加入决策交接、配置生成和只读 MCP 自检，双客户端真实使用仍待实机验收。验收见 [docs/d13-acceptance.md](docs/d13-acceptance.md)。

## D12 上下文导出

生成有证据的上下文后，在结果页点击“复制 Markdown”或“下载 Markdown”。导出包含查询、资料库 ID、检索时点、预算、每份证据的原文和完整引用标识，以及服务返回的完整上下文。引用保留文档 checksum、段落 hash、lineage 和字符范围，可交给另一个 AI 工具核对。导出的文件额外包含说明和证据清单，长度会超过上下文预算。

复制使用浏览器剪贴板；拒绝、缺失或 5 秒内未确认时显示下载替代，下载不依赖剪贴板权限。文件采用 UTF-8，原文中的 CRLF、emoji、HTML 和 Markdown 保留；文件名包含模式和检索时点，不包含查询或个人路径。更改参数或模式后旧导出结果清除，零预算或无匹配结果不可导出。导出在浏览器内完成，不发送文件或查询，不写入个人资料库。

D12 本地开发完成，尚未推送；正式 GitHub Pages 保持 D11。[打开 D12 临时上下文导出预览](https://1b54680e5cc8.aime-app.bytedance.net/#context?mode=sample)。选择“健康检查”和默认预算，生成后复制或下载 Markdown。云端浏览器核对 6 组有证据样例的原生剪贴板写入与下载内容一致；模拟拒绝后可下载，空结果不可导出，本机入口被阻断。17 个线上文件与构建一致，导出按钮和失败替代提示无明显视觉问题；自动网络捕获仍为 inconclusive，详见 D12 验收记录。

## 安装前端依赖

需要 Node.js 22.12 或以上，以及 pnpm 12.4.2。前端依赖使用上游已提交的锁文件。

```sh
cd web
pnpm install --frozen-lockfile
cd ..
```

## 查看静态样例

```sh
pnpm build:preview
pnpm preview
```

打开终端显示的地址，例如 `http://127.0.0.1:4173/#home`。构建输出为 `web/dist-preview/`，使用相对资源地址和 hash 路由，可用于后续 GitHub Pages 发布。直接双击 `index.html` 会受浏览器本地文件限制，应使用静态 HTTP 服务。

## 连接真实 Python 服务

需要 Python 3.11 或以上。开发阶段暂由开发者安装运行时；内置 Python 的桌面安装包按后续计划提供。

macOS / Linux：

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements-local.txt
KNOWLEDGE_PYTHON="$PWD/.venv/bin/python" pnpm dev:local
```

Windows PowerShell：

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-local.txt
$env:KNOWLEDGE_PYTHON = (Resolve-Path .\.venv\Scripts\python.exe).Path
pnpm dev:local
```

打开 `http://127.0.0.1:5173/#home`。脚本默认把公开样例导入独立的 `.knowledge/workbench-demo.db`，启动只读 Python 服务，再启动工作台。访问密钥在每次启动时随机生成，只通过服务进程环境传递，不写入文件或浏览器。

可以指定已有数据库与两个不同的端口；参数以独立数组传递，支持空格路径：

```sh
pnpm dev:local --database "资料库/knowledge.db" --api-port 8001 --web-port 5174
```

指定的数据库必须已存在，且已由 `knowledge-ykforward==0.1.0` 准备好 schema。服务默认使用 SQLite 只读连接，启动时不建表、不迁移、不回填 FTS；默认开发样例的导入在服务启动前单独执行。数据库文件被替换时返回 409，需要重启以重新绑定。开启 D4 导入后，写入使用独立的 SQLite 读写连接，列表继续使用只读连接。

若只启动 `pnpm dev`，工作台仍能展示样例，但连接检查会显示未配置；连接外部已启动的服务时，需要通过进程环境提供 `KNOWLEDGE_MANAGEMENT_ORIGIN` 与匹配的 `KNOWLEDGE_API_KEY`。不要把密钥放在 `VITE_*` 变量中。原包 API 没有工作台列表路由，真实资料库浏览需要本项目 D3 运行时；仅连接原包会提示列表接口缺失。

本机服务新增以下经过认证的 GET 接口，前端通过同源代理读取，凭据由代理在服务端注入：

```text
GET /v1/workbench/library/sources?limit=20&offset=0
GET /v1/workbench/library/documents?limit=20&offset=0&source_id=<UUID>
```

`source_id` 可省略；每页 1—100 条，`offset` 为 0—100000，未知和重复参数被拒绝。浏览器不能指定数据库路径。列表只返回展示所需字段，来源 URL 去除凭据、查询参数和 fragment；本机列表不返回正文。分页与筛选保存在 hash 中，刷新或后退可恢复。历史版本是否可检索由生命周期与查询时点决定。

## 导入一份本机资料

完成上述 Python 安装后，macOS、Windows 和 Linux 均使用同一启动参数：

```sh
pnpm dev:local --enable-import
# 也可以指定已有资料库
pnpm dev:local --enable-import --database "资料库/knowledge.db"
```

打开 `http://127.0.0.1:5173/#import?mode=live`，核对目标库路径与标识，选择文件后点击“开始导入”。支持 `.md`、`.markdown`、`.txt`，大小最多 1 MiB，内容为 UTF-8（允许 BOM），中文和空格文件名可用；空白、二进制、路径和 Windows 保留文件名会被拒绝。D4 已通过 Linux x64、macOS arm64 和 Windows x64 的实际系统／打包运行时验证；最低 OS 与安装包仍待后续验收。

原始文件保存到数据库旁的 `<数据库文件名>.workbench-imports/<文件名SHA256>/<原文件名>`。同名文件使用同一来源，默认“保留版本”：相同内容读取已有版本，新内容创建版本，再导入旧内容可能恢复旧版本；“同名跳过”在该工作台托管名称已有来源时保留现有原文与当前生效版本。不同名称仍可创建不同来源。

成功页显示文档 ID、SHA-256 和知识单元数量，目标库数量同步更新，“查看此来源的文档版本”进入 D3 列表并重新读取。上传期间禁止重复提交。网络断开或服务异常时可能已发生写入，页面提示先核对资料库；没有自动重试写请求，也不承诺上游多事务导入完全回滚。

新增接口如下。POST 使用 raw 文件字节，不依赖 multipart；浏览器通过同源代理访问，独立写密钥在服务端注入。

```text
GET /v1/workbench/imports/capabilities
POST /v1/workbench/imports?filename=<URL编码文件名>
Content-Type: application/octet-stream
X-Knowledge-Intent: single-file-import
X-Knowledge-Library: <启动时绑定的资料库ID>
```

默认不开启导入。启动器仅在显式添加 `--enable-import` 时生成独立写凭据；D6 在默认只读启动时也设置固定 Origin，密钥只通过进程环境传递。POST 校验写凭据、同源 Origin、意图与库标识，拒绝额外或重复参数，上传有流式大小限制与读取超时。服务仅绑定启动时指定的资料库；浏览器不接受数据库路径。

## 导入状态与单项重试

D5 页面显示来自服务的“处理中／成功／同名已跳过／失败／结果待核对”。底部展示最近 10 条导入记录和尝试次数，可刷新；处理期间定时读取状态。启用导入时，服务在原文目录内创建独立 `jobs.sqlite3`，保存任务与上传字节，不修改 Python 核心的 schema。只读启动可读取已有记录，不创建记录库。同一资料库只允许一个启用导入的工作台宿主持有任务写锁。

原文保存位置不可用或导入服务正忙等可确认未开始写库的失败，修复后点击“重试此项”，重试沿用原任务和已保存字节。请求标识防止创建请求重放，同一次重试使用原尝试次数防止重复执行。UTF-8／内容问题需修正后重新选择文件；发生中断或写入结果不确定时不提供重试。没有自动写重试、后台队列或数据库跨事务回滚保证。

传输失败后可用“查询本次任务”恢复服务已记录的结果，同一所选文件再次提交保持请求标识。D5 原文与任务字节会持续占用本机磁盘；停服务后备份数据库及整个 `.workbench-imports` 目录。更换数据库文件后旧绑定的任务不可重试。D4 原有 raw 上传接口保留兼容，其历史上传没有 D5 任务记录。

```text
GET /v1/workbench/imports/jobs
GET /v1/workbench/imports/jobs/<UUID>
POST /v1/workbench/imports/jobs?filename=<URL编码文件名>&policy=version|skip
X-Knowledge-Request: <UUID，同一创建请求固定>
POST /v1/workbench/imports/jobs/<UUID>/retry?attempt=<当前尝试次数>
```

创建请求仍使用 raw 文件字节与 D4 的独立写权限。重试不再上传文件，正文为空；记录接口不返回上传正文或凭据，代理与客户端最多读取 64 KiB 的记录响应。

## 检索当前生效知识

使用 `pnpm dev:local` 启动后，打开 `#search?mode=live`，核对目标资料库，输入 1—2000 字符的单行关键词。无需开启导入权限。查询固定为 lexical、active、top_k=5；不接受 vector、历史范围或任意数据库参数。服务和页面分别校验请求与结果，查询不放入网址、浏览器存储或日志。

结果展示段落前 1200 字符、来源、标题路径、当前生效标签、文档／知识单元 ID、checksum 和原段落字符范围，可跳转完整证据及该来源的文档版本列表。加载中可以取消；服务超时、响应异常、库绑定变化均显示失败，只有成功的空结果显示无匹配。

```text
POST /v1/workbench/search
Content-Type: application/json
X-Knowledge-Intent: knowledge-search
X-Knowledge-Library: <启动时绑定的资料库ID>
body: {"query":"关键词"}
```

同源代理注入读凭据，拒绝额外控制字段、限制请求为 8192 字节、响应为 64 KiB；本机默认使用固定 Origin。直接连接外部服务时还需设置与前端端口匹配的 `KNOWLEDGE_WORKBENCH_ORIGIN`。公开模式仅有四条预置查询，真实执行于上游 0.1.0 的隔离样例库，命中数为 2、2、1、0。`scripts/generate-search-sample.py --check` 校验样例可复现；公开页面无个人查询输入或本机请求。

## 查看完整段落与版本证据

从检索结果点击“查看完整证据”。详情 hash 固定资料库、知识单元、文档 ID 和 checksum，支持刷新与后退；版本变化时不会自动改读最新版本。默认只读启动可用，需本项目 D7 运行时。这里的完整原文是所选知识单元保存的完整段落，整篇文档可在 D8 文档详情中查看。

页面显示完整文本、Unicode 字符范围、段落 SHA-256、文档 checksum、来源与跨版本线索 ID、版本导入时间和真实 revision ID。后端复用上游 `ManagementService.evidence` 核对历史锚点，前端再计算文本 hash；需 HTTPS 或 loopback 等支持 Web Crypto 的环境。段落状态来自读取时点，读取旧证据不会使其重新参与当前检索。

```text
#evidence/<知识单元UUID>?mode=sample|live&document=<文档UUID>&checksum=<SHA256>&library=<库ID>
GET /v1/workbench/evidence/<知识单元UUID>?document_id=<文档UUID>&checksum=<SHA256>&library_id=<库ID>
```

接口经同源代理注入读凭据，只接受三个唯一参数与 GET；响应上限 2 MiB，超过上限显示失败，不展示截断正文。库绑定、版本或完整性不匹配显示错误，可手动重试；切换引用后旧响应不能覆盖新页面。公开样例提供四个真实生成的独立证据包，使用固定合成语料和真实版本锚点，禁止本机证据深链接。`scripts/generate-evidence-sample.py --check` 可复现校验。

## 查看文档详情

在资料库的“文档版本”列表点击“打开文档详情”，或从证据页点击“查看完整文档”。本机默认只读启动可用，需本项目 D8 运行时。详情固定文档 ID、checksum 和资料库，不读取当前源文件替代历史内容。

```text
#document/<文档UUID>?mode=sample|live&checksum=<SHA256>&library=<库ID>
GET /v1/workbench/documents/<文档UUID>?checksum=<SHA256>&library_id=<库ID>
```

文档元数据映射原包 `ManagementService.document`，工作台补充来源与内容。按知识单元保存的字符范围还原全文，只有 SHA-256 与文档 checksum 一致才展示完整内容；前端再次校验 hash，正文使用文本节点。部分 TXT 的末尾空白未被原包保存时，或段落缺失／篡改，页面保留元数据并提示全文暂不可用，不猜测缺失字符或展示部分内容作为全文。

GET 经同源代理注入读凭据，拒绝未知／重复参数和正文；响应上限 2 MiB、最多读取 10000 个知识单元。公开样例的四份文档来自发行快照，已在隔离资料库核对全文一致。历史版本选择与 lineage 浏览按 D9 继续开发。

## 验证

先设置 `KNOWLEDGE_PYTHON`，执行 `pnpm diagnose` 可获得不包含凭据和路径的运行时报告。FTS5 检查会在内存库创建全文表、写入样例并执行匹配；外部服务所属 Python 没有检测时显示“未验证”。MCP 依赖能导入不表示 AI 客户端已接入。

```sh
pnpm verify
pnpm verify:preview
```

完整真实服务检查使用隔离临时数据库：

```sh
KNOWLEDGE_PYTHON="$PWD/.venv/bin/python" node scripts/verify-service.mjs
```

PowerShell 先设置上面的 `KNOWLEDGE_PYTHON`，再运行 `node scripts/verify-service.mjs`。它检查真实健康、认证管理读取、断开状态及凭据边界，并将结果写入 `docs/d1-service-verification.json`。

D1 的历史记录见 [docs/d1-acceptance.md](docs/d1-acceptance.md)。`pnpm verify:runtime` 检查真实导入、能力探测、来源与文档列表、资料库身份、读取前后数据库 SHA-256、重复启动、正常停止及原端口重启，结果保存到被 Git 忽略的 `verification/`。D3 已在 Linux x64、macOS arm64 与 Windows x64 通过系统 Python、SQLite 专项与打包小样验证；六份实际运行记录见 [docs/d3-verification.json](docs/d3-verification.json)。

D3＋D4 的 SQLite 与导入专项测试使用临时资料库：

```sh
"$KNOWLEDGE_PYTHON" -m pip install -r runtime/requirements-test.txt
"$KNOWLEDGE_PYTHON" -m unittest discover -s runtime -p 'test_*.py' -v
```

PowerShell 用 `& $env:KNOWLEDGE_PYTHON` 调用相同命令。测试依赖与实际运行时依赖分开维护。

D4 本轮完整检查 605 项通过、2 项上游实机测试跳过；公开样例专项 95 项通过，静态构建 17 个文件检查通过；Python 专项 18 项通过（D3 8 项、D4 10 项）。Linux x64 系统 Python 和打包运行时均完成实际上传、结果查询、默认关闭、起停与端口关闭验证。D4 未借用 D3 的三平台记录作为本轮通过证据，详见 [docs/d4-verification.json](docs/d4-verification.json)。

D5 完整前端检查 611 项通过、2 项上游实机测试跳过，公开样例专项 95 项与 17 个静态产物检查通过。Linux x64、macOS arm64、Windows x64 均完成 31 项 Python 专项测试，以及系统／打包运行时的任务重放、同名跳过、失败原因和重启保留验证。Windows 首次流水线因测试连接未关闭而清理失败，修正后已重跑通过。云端浏览器实际检查保存故障、修复后的单项重试、同名跳过和重启后的记录，详见 [docs/d5-verification.json](docs/d5-verification.json)。原生文件选择、最低 OS 与桌面安装包仍待验收；CI 未安装 MCP 可选依赖，不作为 AI 客户端接入通过的证据。

D6 前端 627 项通过、2 项上游实机测试跳过，预览 98 项和 17 个静态产物检查通过。Linux x64、macOS arm64、Windows x64 各 39 项 Python 测试，以及六份系统／打包运行时记录均通过；公开预览四条检索、无匹配、来源版本跳转及本机入口阻断已验收，全部 17 个部署文件与构建一致。详见 [docs/d6-verification.json](docs/d6-verification.json)。

D7 前端 641 项通过、2 项上游实机测试跳过；预览 101 项与 17 个静态文件检查通过；Python 47 项通过。Linux x64 系统与新构建打包运行时均通过 24 项检查。云端浏览器确认 1792 字符完整段落、更新后的旧版本证据、错误 checksum 拒绝与超时重试。D7 的 macOS／Windows 与正式 Pages 能力已随 D8 一并验收，独立 D7 CI 未执行，详见 [docs/d7-verification.json](docs/d7-verification.json)。

D8 本地前端 655 项通过、2 项上游实机测试跳过；预览 103 项与 17 个静态文件检查通过；Python 55 项通过。Linux 系统与新构建打包运行时各 26 项检查通过。D7、D8 已一起推送；三平台各 55 项 Python 测试与六份系统／打包运行时记录通过，正式 Pages 文档与证据流程已验收，详见 [docs/d8-verification.json](docs/d8-verification.json)。

## Python 打包小样

按当前平台安装构建依赖，再生成包含解释器和依赖的目录：

```sh
"$KNOWLEDGE_PYTHON" -m pip install -r runtime/requirements-build.txt
pnpm build:runtime
```

PowerShell 使用 `& $env:KNOWLEDGE_PYTHON -m pip install -r runtime/requirements-build.txt`。打包输出为 `.runtime/dist/knowledge-runtime/`，Windows 的程序带 `.exe` 后缀。指定该程序后，`dev:local` 与 `verify:runtime` 使用内置解释器，不再调用系统 Python：

```sh
KNOWLEDGE_RUNTIME="$PWD/.runtime/dist/knowledge-runtime/knowledge-runtime" pnpm verify:runtime
```

PowerShell 设置 `$env:KNOWLEDGE_RUNTIME = (Resolve-Path .\.runtime\dist\knowledge-runtime\knowledge-runtime.exe).Path` 后运行 `pnpm verify:runtime`。同样可以运行 `pnpm dev:local` 查看连接页。

这是运行时可行性小样，仍需要 Node 运行前端启动器；不包含 Electron 或桌面安装流程。各平台在自身运行器构建，尚未验证最低 OS、签名、公证、安装和升级。完整桌面分发按后续工单开发。

## 源码托管与公开预览

独立前端仓库为 [Ykontheway/knowledge-workbench](https://github.com/Ykontheway/knowledge-workbench)。

[打开 D8 文档与证据体验](https://ykontheway.github.io/knowledge-workbench/#library?mode=sample&tab=documents)。点击“打开文档详情”查看全文和来源，也可从知识检索进入证据后打开完整文档。D7 与 D8 已一起推送，功能与流水线源码为 `5d78954`。三平台各 55 项 Python 测试、六份系统／打包运行时记录通过；四份公开文档、四个证据包、子路径刷新和本机入口阻断通过浏览器检查，17 个线上文件与构建一致。当前视图无明显视觉问题，自动网络检查重试后仍未捕获请求。详见 [D8 验收记录](docs/d8-acceptance.md)。

D6 已推送 `aime/d1-workbench-entry` 分支，功能与验证源码为 `03f1990`，三平台与 Pages 流水线通过。`main` 暂保留 D1 基线。

D7 已于 2026-12-09 随 D8 推送，正式 Pages 已更新为 D8。D7 原临时预览保留为历史入口。[打开 D7 临时检索与证据样例](https://3ca17a23b9a8.aime-app.bytedance.net/#search?mode=sample)。选择“健康检查”并点击“查看预置检索结果”，再打开“查看完整证据”。四个证据包、来源版本跳转、hash 刷新和本机入口阻断已通过浏览器核对，17 个部署文件与构建一致。本机静态服务器的 `/knowledge-workbench/` 子路径刷新也已验证。当前视图无明显视觉问题，自动网络检查重试后仍未捕获请求，详见 D7 验收记录。

[打开 D6 知识检索样例](https://ykontheway.github.io/knowledge-workbench/#search?mode=sample)。无需登录，四条预置查询返回 2、2、1、0 条；可查看来源的文档版本。云端浏览器交互与 17 个文件内容核对通过，视觉未发现明显缺陷；自动网络检查重试后仍未捕获请求，保留该限制。工作流与具体证据见 [D6 验收记录](docs/d6-acceptance.md)。

D4 远端文档提交为 `31fc896`，功能验证与 Pages 源码提交为 `9d6e312`。D5 功能提交为 `8dadac6`，首次推送与 Pages 源码提交为 `7d91d64`；后续 `7033bc4` 修正中断恢复测试的连接清理。D5 推送验收见 [docs/d5-acceptance.md](docs/d5-acceptance.md)。

[打开 D5 临时导入与重试样例](https://5eea035aed2f.aime-app.bytedance.net/#import?mode=sample)。云端浏览器已检查演示失败、单项重试成功、重置记录、选择样例结果及来源版本列表；本机导入深链接被阻断，页面没有个人文件选择入口。17 个部署文件与 D5 构建逐字节一致。视觉检查未发现明显布局问题，自动网络检查仍为 inconclusive，详见 D5 验收记录。此入口为临时固定样例预览。

Pages 样例预览使用 `.github/workflows/pages-trial.yml`，从当前工作分支构建并验证固定样例，随后上传同次构建的产物；D7 已补齐检索到完整证据体验，正式 Pages 已随 D8 更新并验收。D3 发布与检查结果见 D3 验收记录。源码首次推送说明见 [docs/github-first-push.md](docs/github-first-push.md)。公开预览只使用 `web/dist-preview/`，数据库、凭据、虚拟环境和日志不进入仓库或站点。

[打开 D3 资料库样例](https://ykontheway.github.io/knowledge-workbench/#library?mode=sample)。该站点无需登录，展示资料库快照与只读回放；不会连接访问者的本机资料库。

D3 Pages 已通过发布、17 个部署文件与构建内容核对、分页与原文展开检查。公开构建的本机模式深链接会被阻断。自动网络抓取未得到确定结果，仍保留该限制；具体证据见验收记录。

[打开 D4 临时导入样例](https://eeb0c62914b1.aime-app.bytedance.net/#import?mode=sample)。此为固定公开快照演示，已检查选择样例、查看结果、进入来源版本列表与本机入口阻断；17 个部署文件与构建内容一致。该地址保留为 D4 历史临时验收入口；自动网络检查仍未得到确定结果。

[打开 D5 导入与重试样例](https://ykontheway.github.io/knowledge-workbench/#import?mode=sample)。已检查失败→重试成功→重置、样例结果→来源版本列表与本机入口阻断；17 个部署文件与 D5 构建逐字节一致。自动网络检查重试后仍为 inconclusive，视觉未发现明显缺陷。Pages 流水线记录见 D5 验收说明。

本项目暂不发布 npm 或 PyPI 包，也没有复制上游的 PyPI 发布工作流或 Secret。未来如果需要独立的 Python distribution，再确定新的包名与发布权限。

## 许可

Apache-2.0。上游来源为 [knowledge-ykforward 0.1.0](https://pypi.org/project/knowledge-ykforward/0.1.0/) 与 [knowledge 仓库](https://github.com/Ykontheway/knowledge)。保留 [LICENSE](LICENSE) 与 [NOTICE](NOTICE)。


## D14—D17 决策交接与 AI 工具接入

- D14：任务中添加候选决策，手动确认后显式保存；交接 Markdown 包含候选／确认状态、摘要、待办、任务版本和真实索引锚点。新字段兼容旧任务记录，默认只读继续可查看。
- D15：侧栏「AI 工具接入」打开 `#tools?mode=sample`，查看 macOS／Windows 示例配置并校验绝对路径。`#tools?mode=live` 从本机宿主生成 Cursor 与 Claude Code 的项目配置，绑定同一资料库；复制后合并到 `.cursor/mcp.json` 和 `.mcp.json`，保留已有配置。
- D16：本机页面可主动运行真实 stdio MCP 子进程，检查初始化、六个只读工具、检索、完整证据以及任务版本与交接 hash。公开网页不会执行本机自检。此结果仅说明宿主可通信。
- D17：已保存任务的「到 AI 工具接续此版本」生成接续指令与双客户端操作指引；新增 `scripts/verify-client-traces.py` 核对两端导出的配对工具调用、任务版本和同一证据。实际 Cursor／Claude Code 验收仍待完成，不能用 SDK 自检或模型自述替代。

本机运行需更新依赖：

```bash
python -m pip install -r requirements-local.txt
pnpm dev:local -- --database /absolute/path/library.db
# 需要保存任务时启用已有独立写权限
pnpm dev:local -- --database /absolute/path/library.db --enable-import
```

Windows 使用相应盘符绝对路径；路径有空格时按终端规则加引号。配置 JSON 使用参数数组保留空格。工作台运行时依赖 `knowledge-ykforward[api,mcp]==0.1.0`，提供原五个只读工具和新增的 `get_task_handoff(task_id, revision)`；单独的上游 `knowledge-mcp` 不提供任务交接工具。使用打包运行时需要重新构建 D17 小样。

接入步骤和当前验收边界见 [docs/ai-client-handoff.md](docs/ai-client-handoff.md)；本轮验证见 [docs/d14-d17-acceptance.md](docs/d14-d17-acceptance.md)。


本轮已推送到 `aime/d1-workbench-entry`，包含此前未推送的 D12／D13。最新代码 `3304929` 的 Linux、Windows CI 已通过，系统／打包运行时各 50 项；macOS 前一提交通过，最新复验仍排队。D17 真实双客户端验收尚未完成。详细结果见 `docs/d14-d17-acceptance.md` 和 `docs/d14-d17-verification.json`。
