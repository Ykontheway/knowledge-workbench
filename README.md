# Knowledge Workbench · 知识工作台

配合 `knowledge-ykforward==0.1.0` 使用的 React 工作台，当前版本为 `0.1.0-d3`。

前端作为独立 GitHub 项目维护，Python 核心继续来自 [Knowledge](https://github.com/Ykontheway/knowledge)。`knowledge-ykforward==0.1.0` 已于 2026-11-25 发布，本项目直接安装该版本。项目关系与接续说明见 [docs/project-boundary.md](docs/project-boundary.md)，本轮增量见 [CHANGELOG.md](CHANGELOG.md)。

D1 增加统一入口、服务连接状态和本机开发启动脚本。快照、回放、证据与版本页面复用上游发行源码，来源与修改记录见 [NOTICE](NOTICE)。

D2 增加运行环境诊断、实际词法上下文能力检查、Python 打包小样、三平台验证与 Pages 样例试发布流水线。实际运行结果与剩余限制见 [docs/d2-acceptance.md](docs/d2-acceptance.md)。

D3 增加资料库浏览：真实来源与文档版本列表、来源筛选、分页、空态和固定样例原文。实际验收与平台限制见 [docs/d3-acceptance.md](docs/d3-acceptance.md)。

## 当前可体验的能力

- `#home`：工作台入口与样例快捷导航。
- `#connection`：真实连接与管理/词法上下文能力状态，可重新检查；展示启动时 Python、FTS5 与 MCP 依赖检测。
- `#library?mode=sample`：浏览公开快照的 2 个来源、4 个文档版本，可筛选、翻页并展开版本信息与原文。
- `#library?mode=live`：读取启动时绑定的本机资料库，展示路径、资料库标识、来源与历史文档版本，可进入已有版本详情页。
- 版本快照和只读回放：沿用包内公开合成样例，不表示实时检索结果。
- 本机只读工作台：连接真实服务后查看管理接口提供的内容。

静态预览禁用本机连接检查及真实更新入口。个人资料导入 UI、任务交接和 AI 客户端配置仍按后续工单开发；上游已有页面的复用不等于这些新能力已经完成。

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

指定的数据库必须已存在，且已由 `knowledge-ykforward==0.1.0` 准备好 schema。D3 服务使用 SQLite 只读连接，启动时不建表、不迁移、不回填 FTS；默认开发样例的导入在服务启动前单独执行。数据库文件被替换时列表返回 409，需要重启以重新绑定。

若只启动 `pnpm dev`，工作台仍能展示样例，但连接检查会显示未配置；连接外部已启动的服务时，需要通过进程环境提供 `KNOWLEDGE_MANAGEMENT_ORIGIN` 与匹配的 `KNOWLEDGE_API_KEY`。不要把密钥放在 `VITE_*` 变量中。原包 API 没有工作台列表路由，真实资料库浏览需要本项目 D3 运行时；仅连接原包会提示列表接口缺失。

本机服务新增以下经过认证的 GET 接口，前端通过同源代理读取，凭据由代理在服务端注入：

```text
GET /v1/workbench/library/sources?limit=20&offset=0
GET /v1/workbench/library/documents?limit=20&offset=0&source_id=<UUID>
```

`source_id` 可省略；每页 1—100 条，`offset` 为 0—100000，未知和重复参数被拒绝。浏览器不能指定数据库路径。列表只返回展示所需字段，来源 URL 去除凭据、查询参数和 fragment；本机列表不返回正文。分页与筛选保存在 hash 中，刷新或后退可恢复。历史版本是否可检索由生命周期与查询时点决定。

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

D3 的 SQLite 专项测试使用临时资料库：

```sh
"$KNOWLEDGE_PYTHON" -m pip install -r runtime/requirements-test.txt
"$KNOWLEDGE_PYTHON" -m unittest discover -s runtime -p test_library.py -v
```

PowerShell 用 `& $env:KNOWLEDGE_PYTHON` 调用相同命令。测试依赖与实际运行时依赖分开维护。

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

独立前端仓库为 [Ykontheway/knowledge-workbench](https://github.com/Ykontheway/knowledge-workbench)。D3 已推送到 `aime/d1-workbench-entry` 分支，三平台验证通过；`main` 暂保留 D1 基线，尚未合并 D3。

Pages 样例预览使用 `.github/workflows/pages-trial.yml`，从当前工作分支构建并验证固定样例，随后上传同次构建的产物；正式首周检索与证据体验在 D7 完成。D3 发布与检查结果见 D3 验收记录。源码首次推送说明见 [docs/github-first-push.md](docs/github-first-push.md)。公开预览只使用 `web/dist-preview/`，数据库、凭据、虚拟环境和日志不进入仓库或站点。

[打开 D3 资料库样例](https://ykontheway.github.io/knowledge-workbench/#library?mode=sample)。该站点无需登录，展示资料库快照与只读回放；不会连接访问者的本机资料库。

D3 Pages 已通过发布、17 个部署文件与构建内容核对、分页与原文展开检查。公开构建的本机模式深链接会被阻断。自动网络抓取未得到确定结果，仍保留该限制；具体证据见验收记录。

本项目暂不发布 npm 或 PyPI 包，也没有复制上游的 PyPI 发布工作流或 Secret。未来如果需要独立的 Python distribution，再确定新的包名与发布权限。

## 许可

Apache-2.0。上游来源为 [knowledge-ykforward 0.1.0](https://pypi.org/project/knowledge-ykforward/0.1.0/) 与 [knowledge 仓库](https://github.com/Ykontheway/knowledge)。保留 [LICENSE](LICENSE) 与 [NOTICE](NOTICE)。
