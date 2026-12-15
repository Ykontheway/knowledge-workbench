# D18—D21 桌面工作台

当前工作台为 `0.1.0-alpha.2`。本页保留 D18—D21 桌面生产资源与 MCP 的运行说明；D22—D28 的安装候选、备份恢复、诊断与手动升级见 [Alpha 安装升级说明](alpha-install-upgrade.md)。Python 核心仍固定为 `knowledge-ykforward[api,mcp]==0.1.0`，自动升级尚未实现。

## 启动生产桌面

准备 Node ≥22.12（已验证 22.23.4）、pnpm 12.4.2 和 Python ≥3.11。在项目根目录执行：

```sh
pnpm install --frozen-lockfile
node node_modules/electron/install.js
python -m pip install -r runtime/requirements-build.txt
pnpm build:runtime
pnpm build
node scripts/build-desktop.mjs --with-runtime
pnpm desktop
```

Linux 开发环境还需要图形显示和 Electron 系统库。macOS／Windows 构建各自平台的运行时，不能使用 Linux 产物。Python 可执行路径不在 PATH 时设置 `KNOWLEDGE_PYTHON`；只使用当前机器上的实际绝对路径。

只开发 UI 时可运行 `pnpm build:desktop`，此模式依赖匹配的系统 Python；稳定 MCP 需要冻结运行时。桌面加载 `desktop/dist/web/dist`，无需启动 Vite。该目录是运行资源，尚不是可分发安装包。

## 本机操作

桌面首次启动使用应用数据目录中的隔离样例库，默认只读。应用名为 `Knowledge Workbench`，数据通常存放于 macOS 的应用支持目录、Windows 的 Roaming 应用数据目录、Linux 的用户配置目录；实际路径以资料库页与生成配置为准，不猜测用户名。

在入口或连接页的“桌面后台服务”先停止服务，勾选“允许本次服务导入与任务保存”，再启动。该权限只用于当前服务，重开桌面时恢复只读。服务停止后库和导入记录保留；再次启动沿用同一库。发生故障时可重试；重复启动请求复用同次启动，只产生一个后台服务。

进入“单文件导入→本机导入”，原生选择文件、目录，或拖入本机文件／目录。目录只读取第一层，最多 100 个候选文件；跳过子目录、链接、不支持的文件、超限文件及归一化后同名文件。单个文件为非空 UTF-8 Markdown／TXT，≤1 MiB。清单逐项“载入这一项”，再使用原有“导入文件”提交；选择本身不上传。取消原生对话框保留已有清单和资料库，最近目录也不变。

最近目录保存在本机设置中；再次选择会打开原生对话框供确认。Renderer 只持有短期令牌、名称与大小，没有任意文件路径读取接口。文件发生替换或修改后，需要重新选择。

正常关闭窗口即退出桌面，并清理本次管理的服务进程组；启动失败和 renderer 崩溃也会清理。清理仅针对自己创建的 PID／进程组，不按进程名称搜索，不关闭 AI 客户端拥有的 MCP。操作系统强制结束主进程的情形仍需后续安装级验证。

Windows API 额外将自身和后代加入专属 Job Object，API 退出／崩溃时句柄关闭并清理后代；外部客户端 MCP 不加入该 Job。该分支需 Windows CI／实机确认。

## 稳定 MCP

包含冻结运行时的桌面启动时，在应用数据目录的 `mcp/` 下准备：

- `launcher/knowledge-runtime[.exe]`：固定的 bootstrap 命令路径；
- `runtimes/<内容 SHA-256>/`：不可覆盖的运行时版本目录；
- `current.json`：原子替换的安装指针，schemaVersion 为 1；
- `libraries/workbench.db`：位于应用数据目录下，与 MCP 目录并列的稳定库路径。

在本机“AI 工具接入”读取实际配置。固定 command 指向 launcher，参数为 `--mcp-installed --installation <mcp目录> --database <实际库路径> --library-id <当前库ID>`。合并到 Cursor 的 `.cursor/mcp.json` 或 Claude Code 的 `.mcp.json`，保留原有 `mcpServers`。工作台不会修改全局或项目客户端配置，也不会代用户安装、登录客户端。

外部客户端独立启动 stdio MCP；bootstrap 按指针选择运行时，仅继承 stdio，不启动 UI 或 API。关闭 UI 后，已有外部会话可继续，新的外部会话也可启动。只提供五个原包只读工具和 `get_task_handoff`，不允许外部客户端直接写任务。

安装新运行时先诊断，再复制到新的内容目录并核对；完成后更新安装指针。launcher、旧版运行时与库不覆盖、不清理，旧会话可以完成工作，新会话选择新版本。传给子进程的 PyInstaller 环境会重置，避免沿用 bootstrap 的旧资源目录。此机制验证了升级路径选择，完整应用升级／回滚／旧版本回收仍按后续工单实现。

公开网页的“桌面与稳定 MCP 向导”可切换两平台配置结构。示例路径和库 ID 必须替换；真实配置以本机生成结果为准。宿主 SDK 自检不代表 Cursor／Claude Code 已实际接入。

## 可复现检查

```sh
pnpm verify
pnpm verify:preview
python -m pip install -r runtime/requirements-test.txt
python -m unittest discover -s runtime -p 'test_*.py'
pnpm verify:desktop
pnpm verify:desktop:ui
```

稳定指针测试需要 `KNOWLEDGE_RUNTIME` 指向本平台冻结可执行文件；未指定会明确跳过这一个测试。Electron 集成验证前需要 `pnpm build && node scripts/build-desktop.mjs --with-runtime`。Linux 无显示环境使用 `xvfb-run -a pnpm verify:desktop:ui`。以 root 身份运行容器测试时可仅对验证设置 `KNOWLEDGE_ELECTRON_TEST_NO_SANDBOX=1`；该开关由测试脚本处理，生产启动没有此开关。

验证使用临时目录和合成语料，不读取用户私人资料。当前平台记录写入 `verification/desktop-current.json`，包含工作台版本；截图位于同目录。D21 历史结果见 [d18-d21-acceptance.md](d18-d21-acceptance.md)，本轮结果见 [d22-d28-acceptance.md](d22-d28-acceptance.md)。

实现参考 Electron 的 [隔离上下文](https://www.electronjs.org/docs/latest/tutorial/context-isolation)、[IPC](https://www.electronjs.org/docs/latest/tutorial/ipc) 与 [安全指南](https://www.electronjs.org/docs/latest/tutorial/security)。生产通道检查主窗口及主 frame、限定请求／文件令牌／服务动作，复用既有认证与参数验证中间件。
