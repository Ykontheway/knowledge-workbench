# D22—D28 实现与验收记录

日期：2026-12-15。工作分支：`aime/d1-workbench-entry`。工作台 `0.1.0-alpha.1`，核心 `knowledge-ykforward[api,mcp]==0.1.0`。

## 七项任务

| 任务 | 本轮交付 | 已执行的验收 | 保留项 |
|---|---|---|---|
| D22 备份恢复 | 一致快照、完整校验、恢复确认、写入暂停、回滚日志、跨安装重绑定 | Linux／Mac 各 9 项真实 SQLite 测试；两平台安装包备份恢复保留任务 revision、文档 checksum 与单元 ID | 多个真实 AI 客户端同时读取时的人工场景验收 |
| D23 Mac 安装直启 | 原生 arm64／x64 构建流程、DMG／ZIP、内置 Python、Manifest、签名校验 | 用户 Mac 14.8 arm64 原生构建；ZIP 解压到临时安装目录，应用自身 21 项通过；ad-hoc 签名校验通过 | Intel Mac 原生 CI、DMG 拖拽安装及 Gatekeeper 人工验收；Developer ID／公证 |
| D24 Windows 安装直启 | Windows x64 原生流水线、便携 ZIP、FTS5／Job Objects 回归、安装目录启动自检 | 已复用 Windows 专用 Job 模块；本轮没有 Windows 机器，未执行新原生流水线 | Windows 实机起停、检索、安装与任务回归；Authenticode |
| D25 双平台交互 | Cmd／Ctrl 快捷键、输入法组合保护、原生编辑／缩放菜单、焦点与减少动画、换行兼容 | 前端真实组件快捷键检查；Linux／Mac 中文路径导入；LF／CRLF／BOM 校验证据 hash 相同 | 真正 IME、高 DPI、多屏、原生拖拽和对话框操作 |
| D26 版本与手动升级 | 版本入口、升级前备份、格式／降级门禁、稳定 MCP 与旧运行时保留 | 真实升级恢复点、损坏／较新数据阻断、MCP 安装指针与旧版保留测试通过 | 两平台实际旧版应用到新版应用的人工升级 |
| D27 诊断导出 | 版本、运行时检查、最多 100 条服务事件；严格白名单导出；故障与变更说明 | 维护测试与两平台安装包检查确认报告不含凭据、数据库路径和原文 | 收集真实用户启动故障再补充定向修复 |
| D28 首次引导与 Alpha | 两模式引导、样例／真实核心全流程、候选 Manifest、只读发行门禁 | 公开预览 119 项；两平台安装包各 21 项；首次引导与恢复确认前端测试通过 | GitHub Pages 更新、Windows／Intel Mac 新流水线、真实双客户端证据验收与 Releases 发行 |

这些状态区分工程实现、原生应用自检与人工验收。原生自检使用应用自身的 Electron 与内置 Python，不依赖开发 Node／Python 执行业务，也不把 SDK 检查记成 Cursor／Claude Code 客户端验收。

## 验证结果

- `pnpm verify`：753 通过，2 项既有实机测试跳过；类型生成与生产构建通过。
- `pnpm verify:preview`：119 通过，17 个静态文件校验通过。
- Python：全量 106 项通过，结果见同目录 `d22-d28-verification.json`；备份恢复新增 9 项，Linux 与 Mac 均通过。
- `pnpm verify:desktop`：使用冻结运行时执行 6 项，全部通过，包含真实服务、备份恢复、升级门禁与稳定 MCP。
- Linux Electron UI：29 项通过，包含退出工作台后已有与新外部 MCP 会话检索／证据读取。
- Linux x64／Mac arm64 Alpha：ZIP 解压安装后各 21 项通过，涵盖中文导入、检索、完整证据、原文版本、引用上下文、持久任务、稳定 MCP 配置、备份恢复、诊断、样例 UI 与服务起停。

完整无私有路径的 Mac Manifest 与运行记录见 [alpha-macos-arm64.json](alpha-macos-arm64.json)。Mac 构建环境位于用户 PC 的临时目录，使用临时 Python 3.11.18；没有替换系统 Python 或修改 shell 配置。

![Mac arm64 安装应用的公开样例页面](assets/alpha-macos.jpg)

## 包与发行边界

本轮临时公开样例预览：[打开 Alpha 样例](https://9de676ea608b.aime-app.bytedance.net/#home)。这次访问使用用户的本地浏览器，仅浏览该预览站点，已验证三步引导、样例检索、固定段落证据、任务编辑／交接入口及本机深链接阻断；没有读取个人文档，也没有保存新的样例任务。首页、检索与任务页面未发现水平溢出。线上 17 个静态文件均与本地构建逐字一致。

自动视觉检查未发现明显布局或控制台错误，但其网络观测返回 `inconclusive / no_network_requests_observed`；经过重试后仍保留该状态。上述浏览器结果和独立 HTTP／文件校验补充了实际加载证据，不将自动检查本身改记为 passed。GitHub Pages 仍为上轮部署，未在本轮更新。

Mac arm64 产生 DMG 和 ZIP，本地 ad-hoc 签名已通过 `codesign --verify --deep --strict`，没有 Developer ID 和公证。候选包保留在用户 Mac 的 `/tmp/knowledge-d28-native/repo/verification/alpha/`；正式下载入口尚未发布。

Windows／Mac x64 已配置各自的原生 runner；当前分支新代码尚未推送，因此新流水线尚未执行。Linux 产物仅用于工程验证，不冒充其他平台产物。

`pnpm verify:alpha:release` 本轮按预期返回 `blocked`：缺少 Windows／Intel Mac 候选、真实原生交互／升级记录和双 AI 客户端同证据验收。没有合并 main、创建 GitHub Release 或重复发布 PyPI。

备份恢复与手动升级操作见 [alpha-install-upgrade.md](alpha-install-upgrade.md)。发布时需要保留 Manifest 中的真实签名／公证状态，不把候选自检通过写成所有平台已发行。
