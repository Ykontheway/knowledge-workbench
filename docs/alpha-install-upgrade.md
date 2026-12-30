# Alpha 安装、备份、升级与故障恢复

本轮候选与验收状态见 [当前状态表](current-status.md)。

桌面工作台的候选版本是 `0.1.0-alpha.2`，使用的 Python 核心包是 `knowledge-ykforward[api,mcp]==0.1.0`。安装包自带 Electron、工作台页面和适用于当前平台的 Python 运行环境。直接安装桌面版即可，不用另外装 Python 或 Node。

## 平台与安装

| 平台 | 候选格式 | 安装方法 | 本轮状态 |
|---|---|---|---|
| macOS Apple Silicon / arm64 | DMG、ZIP | 打开 DMG，把 Knowledge Workbench 拖到 Applications；或解压 ZIP 后移动 `.app` | 原生构建、ZIP 解压安装与启动自检通过 |
| macOS Intel / x64 | DMG、ZIP | 使用 x64 包，步骤同上 | 原生候选构建、ZIP 安装直启检查通过；实际交互和升级待验收 |
| Windows x64 | ZIP 便携版 | 解压到可写的固定目录，双击 Knowledge Workbench.exe；保留整个目录 | 原生候选构建、ZIP 安装直启检查通过；实际交互和升级待验收 |

Windows Alpha 使用便携安装，暂不提供 MSI／NSIS 安装向导。不要只复制 `.exe`，也不要移动包内 runtime-bundle。Mac 不能使用 Linux 冻结产物，arm64 与 x64 也不能混用。

Mac 候选使用已验证的本地 ad-hoc 签名，没有 Developer ID 签名和 Apple 公证。Windows 候选未配置 Authenticode。系统可能提示来源未验证，正式分发需补齐签名与公证。每个平台的 Manifest 提供版本、架构、文件大小、SHA-256、签名及验收状态；下载后应核对这些信息。

## 第一次使用

1. 打开工作台，在首次引导中体验样例检索、证据和任务交接。
2. 进入「本机连接」，确认桌面服务运行。服务默认只读。
3. 需要导入、保存任务或使用会话与模型时，先停止服务，勾选「允许本次服务导入与任务保存」，再启动。
4. 在导入页选择 Markdown／TXT，载入并确认导入。单文件上限 1 MiB；目录只列第一层，最多 100 项。
5. 检索导入内容，打开完整证据与文档，核对 checksum；保存任务后可以生成交接内容。
6. 在 AI 工具接入页复制 MCP 配置，由外部客户端独立启动。工作台关闭后 MCP 仍可使用。

公开样例不访问个人资料库。样例任务编辑保存在当前浏览器；真实文档、任务和导入记录保存在本机应用数据目录。

## 备份和恢复

「本机连接 → 版本、备份与诊断」提供以下操作：

- **导出一致性备份**：选定保存位置后，暂停本工作台服务、取得写宿主锁，使用 SQLite backup 保存知识库、导入日志、任务及托管原文；完成后恢复原服务和写入状态。
- **选择备份并校验**：检查格式、文件大小、成员路径、SHA-256、SQLite 完整性、文档证据关系和任务数量。显示创建时间、文档和任务数，此时不恢复。
- **确认恢复当前资料库**：确认后替换当前文档、任务和导入记录。先保存安全恢复点，失败则自动回滚；正常完成后请重新读取已打开页面。

备份采用 `.knwb` 文件，包含个人内容，应自行妥善保存。候选确认令牌有效 5 分钟；恢复时先复制到宿主管理的私有临时目录，核对候选 SHA-256 后，完整校验和恢复均读取该副本。复制结果变化或令牌过期需要重新选择。恢复不会修改外部 AI 客户端的配置。

主数据库恢复保留原 inode 与资料库身份；跨安装恢复重绑定工作台库标识及托管路径，保留文档／知识单元 ID、checksum 和任务 revision。外部链接或未托管的原文件位置不会被搬迁。跨安装后应重新从工具页生成当前安装的 MCP 配置。

## 手动升级与降级边界

1. 在旧版导出备份，并退出工作台。
2. 用对应平台和架构的新应用替换旧应用，保留系统应用数据目录。
3. 打开新版。新版先检查核心版本和数据格式，发现版本变化时自动保存 `backups/before-<版本>-<时间>.knwb`，再提交版本记录。
4. 检查文档、任务和检索。固定 MCP launcher 路径保留，`current.json` 原子指向新运行时，旧运行时目录继续保留。

当前只接受核心 `0.1.0`、数据格式 `1`；不兼容数据或较新版本记录会阻止旧版启动。升级未就绪时应保留数据和恢复点，重新使用兼容版本，不能删除版本记录绕过检查。

恢复中断时，应用数据中的 `libraries/.knowledge-restore.json` 与 `.knowledge-recovery.knwb` 保存回滚状态。下次启动先恢复安全点，成功才允许启动服务；回滚失败时服务保持停止。不要手工删除这两个文件。

## 故障定位

在「本机连接」导出诊断报告。报告含工作台与核心版本、平台架构、冻结运行时／FTS5 检查、服务状态和最多 100 条有界事件。不导出环境变量、启动参数、凭据、资料库绝对路径、原文或任务正文。

- 运行时检查失败：核对平台与架构，重新完整解压安装包。
- 服务启动失败：保留数据，停止后故障重试；查看运行时检查和 service_start／service_exited 事件。
- 备份写锁占用：停止另一个启用了写入的工作台，重新操作。
- 备份校验失败：重新选取完整备份；坏备份不会替换当前资料。
- 升级／恢复检查失败：保留恢复点、当前应用与诊断报告，用兼容版本恢复。

Cmd／Ctrl+K 打开检索，Cmd／Ctrl+S 保存任务，Cmd／Ctrl+Enter 提交当前表单。中文输入法组合期间不执行这些快捷键；编辑菜单提供原生复制、粘贴、撤销，视图菜单提供缩放。真实输入法、原生对话框与高 DPI 交互仍需单独验收。

## 原生构建和发行门禁

开发者在各目标 OS 执行：

```sh
pnpm install --frozen-lockfile
python -m pip install -r runtime/requirements-build.txt -r runtime/requirements-test.txt
pnpm build:runtime
pnpm build
node scripts/build-desktop.mjs --with-runtime
pnpm package:desktop
pnpm verify:alpha
```

`verify:alpha` 解压候选 ZIP 并启动其中的应用自身。Mac 用 ditto，Windows 用系统 tar，Linux 开发验证用 unzip；测试使用临时合成库，系统 Python 仅用于构建，不用于被测应用的业务运行。

`.github/workflows/alpha-candidates.yml` 在 macOS arm64、macOS x64、Windows x64 各自构建和验收。上传候选、Manifest、检查记录和可用截图；没有自动创建 Release、上传 PyPI 或合并 main 的步骤。

验证实际旧应用到新应用的升级时，可在同一机器运行：

```sh
python scripts/verify-alpha-upgrade.py \
  --previous-app '/absolute/path/to/previous/Knowledge Workbench' \
  --current-app '/absolute/path/to/current/Knowledge Workbench' \
  --output verification/alpha/upgrade.json
```

该脚本依次启动两个真实安装应用，在隔离临时目录核对旧文档、证据标识、任务 revision／checksum、托管原文、固定 MCP launcher 与升级前恢复点。只接受真实应用自身返回的版本，不通过修改版本记录模拟旧应用。脚本结束清理测试库；它不使用用户资料，也不替代原生对话框、输入法、物理屏幕和失败升级的人工验收。

收尾记录绑定被测源码提交。若后续 HEAD 仅增加文档，发行门禁仍须在候选对应提交的独立 checkout 执行，不能把较新 HEAD 填成旧候选的来源。

完成真实原生文件选择、输入法、高 DPI、快捷键、升级与两 AI 客户端同证据验收后，按 `alpha-user-acceptance.example.json` 记录真实结果，保存为 `verification/alpha/user-acceptance.json`。将三平台候选与 Manifest 放到同一目录，运行 `pnpm verify:alpha:release`。三个 Manifest 和应用自身运行记录必须包含同一真实 `sourceCommit`，人工验收也绑定该提交；候选必需格式为 Mac ZIP／DMG 和 Windows ZIP。该门禁只读，缺少任何实际产物或验收项均阻止发行准备。不要把模板里的 pending／false 改成未经验证的通过状态。
