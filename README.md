# Knowledge Workbench · 知识工作台

配合 `knowledge-ykforward[api,mcp]==0.1.0` 使用的 React / Electron 工作台，当前候选版本 **0.1.0-alpha.2**。

[公开样例体验](https://ykontheway.github.io/knowledge-workbench/#home) · [当前交付状态](docs/current-status.md) · [安装、备份与升级](docs/alpha-install-upgrade.md) · [会话与模型使用说明](docs/chat-workbench.md) · [AI 工具接续](docs/ai-client-handoff.md) · [变更记录](CHANGELOG.md)

## 现在可以做什么

- 浏览、导入 Markdown / TXT，查看持久导入记录、重复策略与失败项重试。
- 检索当前生效知识，核对固定版本原文、证据 hash、历史与版本差异。
- 生成带引用的上下文，复制或下载 Markdown。
- 保存任务、候选与已确认决策，导出固定任务版本的交接内容。
- 为 Cursor、Claude Code 生成同一资料库的 MCP 配置，执行宿主 stdio 自检。
- 在桌面管理本机服务、选择文件与目录、导出和恢复备份、查看版本及诊断。
- 在统一会话中导入 Knowledge／OpenAI／ChatGPT／Claude JSON，保存完整消息树、来源与模型尝试，导出 JSON 和 Markdown。
- 接入 OpenAI 兼容、Anthropic、Gemini，手动切换模型继续同一会话，或按任务类别自动路由并启用有界失败回退。

共享知识和任务通过 MCP 接续，六个工具均为只读。新增会话与模型功能已接入当前源码，尚未进入旧 Alpha 候选或线上 Pages。聊天 JSON 保留全部记录，附件文件、客户端私有状态及统一账号管理的范围见[会话使用说明](docs/chat-workbench.md)。

## 公开体验与本机体验

| 入口 | 可体验范围 | 数据位置 |
| --- | --- | --- |
| GitHub Pages | 固定公开检索、证据、历史、上下文与任务演示 | 合成样例；任务编辑仅保存在当前浏览器 |
| 源码本机版 | 真实资料库、导入、任务与 MCP 配置 | 绑定的本机数据库及受管目录 |
| 原生候选 | 内置 Electron / Python，备份、文件操作和服务管理 | 系统应用数据目录 |

公开站点无需登录，不接收个人资料，也不会访问本机服务。候选包的平台验收与正式发行状态以 [当前状态表](docs/current-status.md) 为准，不能由网页可访问推断安装包已发行。

## 从源码运行

需要 Node ≥22.12、pnpm 12.4.2、Python ≥3.11。Python 核心使用已经发布的 0.1.0，本项目不重新发布该版本。

macOS / Linux：

```sh
pnpm install --frozen-lockfile
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements-local.txt
export KNOWLEDGE_PYTHON="$PWD/.venv/bin/python"
pnpm dev:local
# 需要导入和保存任务时显式启用写入
pnpm dev:local --enable-import
# 连接已有且已准备 schema 的库
pnpm dev:local --database /absolute/path/library.db --enable-import
```

Windows PowerShell：

```powershell
pnpm install --frozen-lockfile
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-local.txt
$env:KNOWLEDGE_PYTHON = (Resolve-Path .\.venv\Scripts\python.exe).Path
pnpm dev:local
pnpm dev:local --database "C:\Knowledge Data\library.db" --enable-import
```

默认地址为 `http://127.0.0.1:5173/#connection`。显式指定的数据库须已存在；不指定时启动器准备独立样例库。停止时按 Ctrl+C。服务默认只读，访问凭据由宿主注入。

单文件为非空 UTF-8 Markdown / TXT，最大 1 MiB；桌面目录读取第一层，最多 100 项。任务保存包含版本冲突和不确定结果保护；发生失败时先核对记录，再手动重试。

## 桌面与 AI 工具

[桌面说明](docs/desktop-workbench.md) 提供生产资源构建和生命周期验证。原生候选包含本平台 Python；使用者无需另外安装 Node / Python。Mac arm64 / Intel 与 Windows x64 分别构建，不能混用运行时。

桌面服务默认只读，导入前在连接页停止服务、启用本次写入并重启。在工具页复制本机生成的配置，合并到 Cursor 的 `.cursor/mcp.json` 或 Claude Code 的 `.mcp.json`，保留原有服务。稳定 MCP 独立于 UI，关闭工作台后仍可读取；宿主自检与真实客户端验收分别记录。

## 验证与发行

```sh
pnpm verify
pnpm verify:preview
pnpm verify:release:contracts
python -m pip install -r runtime/requirements-test.txt
python -m unittest discover -s runtime -p 'test_*.py' -v
pnpm verify:desktop
```

冻结运行时检查设置 `KNOWLEDGE_RUNTIME` 为本平台可执行文件。原生构建、安装后直启、升级与只读发行门禁见 [安装升级说明](docs/alpha-install-upgrade.md)。发行必须核对三平台产物、应用自身版本、同一源码提交、文件 hash 和人工验收；缺项保持阻塞。

当前状态与每轮实际结果集中在 [docs/current-status.md](docs/current-status.md)。历史 D1—D28 验收文件保留原时点记录，后续状态以当前表为准。

问题反馈请在 [GitHub Issues](https://github.com/Ykontheway/knowledge-workbench/issues/new/choose) 填写版本、平台、复现步骤及脱敏诊断。候选下载在验收完成后由 GitHub Releases 提供；临时构建和流水线产物不等于正式发行。

## 项目与许可

Python 核心来自 [Ykontheway/knowledge](https://github.com/Ykontheway/knowledge)；pip 包名为 `knowledge-ykforward`，Python 导入为 `knowledge`，CLI 为 `knowledge` / `knowledge-mcp`。工作台扩展接口与任务交接由本仓库的独立运行时提供，不能只启动上游 API 代替。

Apache-2.0；复用来源及修改记录见 [NOTICE](NOTICE) 和 [项目边界](docs/project-boundary.md)。前端与核心分别管理版本，本项目不复用核心 PyPI 发布工作流或权限。
