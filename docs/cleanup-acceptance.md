# alpha.2 收尾验收记录

2026-12-15，按复盘建议执行 R1—R4。七项问题及远端暴露的平台问题已修复，README、当前状态、反馈入口与发行门禁已统一。历史 D18—D28 四个未推送提交已随本次修复推送 `aime/d1-workbench-entry`。

最终候选和功能验收绑定 `e9bf500a77f2cf3e86f0662e10ae0e8f6f3d98d8`；随后仅回填文档、机器记录、测试注释与结果标识，不把回填提交当作已验收安装包的来源。结果标识修正移除了 Windows 桌面 UI 程序没有单独执行的 PID 探测标签；Windows 所属进程清理另由真实 Python Job Object 回归验证。

## 实际运行

- Python 全量 109 通过；备份专项 12 通过。
- 首轮桌面维护／服务和发行契约 8 通过；加入路径别名回归后冻结桌面全量 10 项通过、无跳过。发行契约 3 项通过。
- 前端完整 753 通过、2 既有跳过；公开 119 通过，17 静态文件验证。
- 升级候选版本后入口／维护组件 8 通过、类型与构建复验通过。

- Linux 生产桌面 29 项通过；最终源码 Linux 安装 ZIP 解压后直启 21 项通过。
- 三平台桌面及运行时 CI 均通过；Intel Mac／Windows 原生候选安装直启各 21 项通过。Windows 桌面程序实际执行 28 项，Linux／Mac 各 29 项；Windows 所属进程清理由 Python Job Object 回归另行验证。
- Mac 14.8 arm64：原生 ZIP／DMG 候选、ZIP 解压后的应用直启、真实 alpha.1→alpha.2 升级。升级核对旧文档、证据标识、任务 revision／checksum、托管原文、固定 MCP launcher、版本记录与恢复点完整性，使用两个真实应用与隔离测试库。

## 正式公开预览

正式站点 https://ykontheway.github.io/knowledge-workbench/#home 已部署 alpha.2，部署来源 `45a93f0`。后续平台与测试修复未改变公开静态资源；线上 17 个文件与当前本地预览构建逐字节一致。HTTP 资源、字体和 hash 刷新验证通过。

用户本地 Chrome 已实际验证首次引导、健康检查检索、固定版本完整证据、新建合成任务保存刷新、live 入口阻断与三阶段回放。观察到的应用请求仅含本站静态资源；浏览器扩展请求单独排除。390px 同源 iframe 渲染没有横向溢出，这是浏览器视口检查，不等于手机实机检查。

## 远端失败闭环

首次及后续定向复验分别暴露：Windows 用只读句柄 fsync、测试 SQLite 句柄未关闭和默认编码、Mac 临时目录别名及复制相对链接被改写、Linux CI sandbox helper 权限、Windows GUI Electron 的 stdin 测试退出控制、Git Bash tar 把盘符路径当作远端主机。均针对实际日志修复；保持普通桌面启动、renderer sandbox 和外部 MCP 独立运行的边界。

最终源码的 [运行时 CI](https://github.com/Ykontheway/knowledge-workbench/actions/runs/49495416076) 与 [桌面 CI](https://github.com/Ykontheway/knowledge-workbench/actions/runs/49495416004) 均已成功。[原生候选 CI](https://github.com/Ykontheway/knowledge-workbench/actions/runs/49495416136) 的 macOS arm64、macOS Intel x64、Windows x64 均已完成原生构建、ZIP 安装直启和 21 项自检，流水线整体成功；同源 Mac 本机安装自检和升级也已通过。失败运行保留历史证据，不改写为成功。

## 仍需人工完成

1. 安装并登录真实 Cursor 与 Claude Code，按 [双客户端接续](ai-client-handoff.md) 使用同一隔离任务的同一 revision，核对共同 unit ID、内容 hash、文档 checksum，并保留真实调用及继续工作记录。当前 PATH 与常见应用路径未发现这两个客户端，不能把 SDK 会话记为真实客户端。
2. 在三平台实际核对原生文件选择／拖拽、中文输入法组合、Cmd／Ctrl 快捷键、高 DPI 与多屏；Intel Mac 和 Windows 还需旧应用到新应用升级与失败恢复验收。Mac 已执行的自动升级不替代这些交互记录。
3. 真实记录填入 `verification/alpha/user-acceptance.json`，和三平台候选共同绑定最终验收源码，再在该提交 checkout 执行 `pnpm verify:alpha:release`。当前门禁实际返回 `blocked`，未创建 Release、tag 或 PyPI 发行。

核心 `knowledge-ykforward==0.1.0` 已正式发布，不重复上传。核心 PR #16 仍 OPEN，main 未合并；其 README 发布记录回填需在独立核心仓库处理。

日志位于被 Git 忽略的 `verification/cleanup-*.log`，测试只使用隔离库与合成数据。可提交的机器摘要见 [收尾结果](cleanup-results.json)，当前交付入口见 [当前状态](current-status.md)。
