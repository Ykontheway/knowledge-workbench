# D18—D21 验收记录

日期：2026-12-15。工作分支：`aime/d1-workbench-entry`。核心包固定 `knowledge-ykforward[api,mcp]==0.1.0`，工作台版本 `0.1.0-d21`。

四任务的代码已实现，Linux 的真实 Electron／API／外部 MCP 集成已通过。macOS 和 Windows 的当前增量实机验收仍待执行；不将待执行的 CI 当成已通过。原生对话框取消目前有契约测试，原生鼠标选择和真实拖拽仍需要交互验收。

| 任务 | 本轮实现 | 实际验收 | 保留边界 |
|---|---|---|---|
| D18 | Electron 生产静态资源、隔离 preload、受限 IPC 与原接口复用 | Linux Electron 加载 `knowledge://app/index.html`，隔离与 sandbox 设置检查、真实连接、中文资料检索、React 检索结果 | macOS／Windows 桌面运行待验证；尚未制作安装包 |
| D19 | 原生文件／目录选择、拖拽授权、最近目录、逐项导入清单 | 实际中文目录与文件读取；IPC 读文件和真实导入完成；取消无副作用、文件变化／符号链接拒绝的自动化测试 | 取消测试使用原生 dialog 契约替身，实际 OS 对话框和真实拖拽交互待验证 |
| D20 | 启停、重试、重复启动控制、只清所属进程；Windows API 专属 Job 约束后代 | 真实服务重复 start 复用、故障 kill 后恢复、renderer IPC 起停；退出后服务端口关闭且所属 PID 消失 | 当前新增 Windows Job 清理与 macOS 运行需 CI／实机确认；强制结束主进程未验证 |
| D21 | 固定 MCP launcher、内容版本目录、原子安装指针、独立 stdio、公开向导 | UI 退出前建立外部 MCP；UI 正常退出后同会话检索／证据通过；UI 缺席时新会话通过；升级指针更新、旧版保留、篡改拒绝 | 这是外部 SDK，不是 Cursor／Claude Code；完整客户端验收沿用 D17 的待验证状态 |

## 验证方法与结果

- `pnpm verify`：749 通过、2 项既有实机测试跳过；类型、契约生成检查与生产构建通过。
- `pnpm verify:preview`：119 通过，公开产物 17 个静态文件；仅公开合成语料，无个人路径／数据库／密钥。
- Python 全量：97 项通过；增加稳定指针验证后，PyInstaller 子进程环境重置的针对性测试也通过。
- 桌面 Node 测试：设置 `KNOWLEDGE_RUNTIME` 后 5 项全部通过，包括真实系统服务或冻结服务、文件授权、IPC 限制与冻结安装指针更新。
- 真实 Electron：Linux x64、Electron 45.7.0，容器测试仅对 Electron 设置 `--no-sandbox`，实际 renderer 的隔离／sandbox 配置仍保持开启。生产启动不带该测试开关。
- 外部 MCP：真正的 stdio 初始化、列出六个工具、检索与完整证据。记录始终保留 `clientVerified:false`。
- 依赖：根 workspace 锁定 Electron／esbuild；原 web 依赖版本完整保留，冻结锁安装通过。

Electron 本轮验证数据与截图由工程自带集成程序生成，使用临时合成库；没有依赖 Vite、Playwright、浏览器 CDP 或 mock API。API／MCP 运行结果可从 `verification/desktop-d21.json` 复现；提交的无私有路径摘要在 [d18-d21-verification.json](d18-d21-verification.json)。

## 平台与接入缺口

本次只读核查发现用户 macOS arm64 上默认 Node 为 18，未使用它运行要求 Node ≥22.12 的增量，也未安装 PC 软件。新增三平台 `.github/workflows/desktop.yml` 已配置，尚未触发，不能宣称三平台通过。

上轮最新代码的 macOS CI `49276502907` 本轮两次只读查询均遇到 GitHub API 网络超时，状态无法确认。此前 D17 的三平台基线记录不等于 D18—D21 的验证记录。

Cursor／Claude Code 的真实使用与登录仍没有新的实机记录。稳定 launcher 的 SDK 验证证明生命周期独立，不能代替两客户端工具调用验收。

## 公开预览与提交

公开增量是桌面说明和 macOS／Windows 稳定 MCP 结构示例，网页仍禁用本机文件、API 和 MCP 操作。已部署 [D21 临时公开预览](https://05713a070c8e.aime-app.bytedance.net/#tools?mode=sample)：17 个文件与构建逐字节一致，匿名 HTTP 与 hash 刷新通过。云端浏览器实际核对 Windows 稳定示例切换、复制到剪贴板、诊断禁用及 live 深链接隔离，未发现横向溢出。自动资源/网络捕获两次重试仍为 inconclusive（未观察到请求），不记为通过。

本轮请求是“完成 D18—D21”，按现有分支开发并本地提交。未推送这些新任务，未创建 PR、合并 main、更新 GitHub Pages、发布 GitHub Release 或重复发布 PyPI。GitHub Pages 仍沿用上轮已发布版本。
