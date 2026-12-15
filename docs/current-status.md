# 当前交付状态

当前候选版本 **0.1.0-alpha.2**；Python 核心 `knowledge-ykforward[api,mcp]==0.1.0`。本页是实现、验证、推送与发行状态的统一入口。D1—D28 历史验收保持原时点记录，不作为当前发布状态。

## 收尾任务

| 任务组 | 当前状态 | 完成标准 |
| --- | --- | --- |
| R1 修复与回归 | 七项修复及远端暴露的平台问题已修复 | 备份、恢复、进程输出、端口与发行负向检查通过 |
| R2 仓库与公开体验 | 开发代码已推送；正式 Pages 已更新并完成文件与浏览器验证 | 最新源码进入开发分支，CI 与站点记录绑定实际提交 |
| R3 原生平台与升级 | 三目标安装自检与原生 CI 全通过，Mac 真实升级通过；人工交互待验收 | 三平台安装后直启、交互和实际旧版升级有记录 |
| R4 客户端与 Alpha | 真实双客户端仍待验证；发行门禁保持阻塞 | 同任务同证据的真实调用与继续工作通过后，才发行下载包 |

## 七项问题修复

| 编号 | 修复 | 验收 |
| --- | --- | --- |
| C1 | 恢复从私有临时目录读取经过候选 hash 核对的副本 | 原路径在完整校验后被替换，恢复仍使用已确认内容；结束清理副本 |
| C2 | 备份成员包含数据库和清单 | 上限内可往返；上限外拒绝且不覆盖已有备份 |
| C3 | 清单 UTF-8 字节数与总大小均在发布前检查 | 长文件名导致超限时明确拒绝，已有备份保留 |
| C4 | 维护命令在 close 后解析 stdout | 主进程先退出、继承管道稍后输出完整 JSON 时结果正确 |
| C5 | API 与网关端口去重，持续碰撞有界拒绝 | 首次端口重复后重新分配；持续碰撞不无限等待 |
| C6 | 根版本、打包应用版本和源码提交共同核对 | 旧应用或旧源码不能成为新版通过候选 |
| C7 | 先核对完整 ZIP／DMG 集合，再核对大小与 hash | 空、缺失、重复、越界名称和篡改安装包均拒绝 |

独立发行契约测试使用合成夹具，不能替代真实安装包或人工验收。

## 已执行检查

- 真实 Python 全量：109 项通过；备份专项 12 项通过。
- 前端完整检查：753 项通过、2 项既有实机检查跳过。版本变更后另完成入口／维护组件、类型与构建复验。
- 公开预览：119 项通过，17 个静态文件本地验证通过。
- 桌面维护、端口和发行契约首轮针对性验证：8 项通过；补充路径别名回归后冻结桌面全量 10 项通过、无跳过。
- 最终候选源码 `e9bf500a77f2cf3e86f0662e10ae0e8f6f3d98d8`：三平台桌面 CI 和运行时 CI 通过；Linux 桌面 29 项，Mac 桌面 29 项，Windows 桌面实际执行 28 项（移除未执行的 PID 探测标识）。
- Linux／Mac arm64 本机安装应用、Intel Mac／Windows 原生 CI 安装应用各 21 项通过。
- Mac 14.8 arm64 实际 alpha.1→alpha.2 升级：8 项通过，旧文档、证据、任务与托管文件保留，固定 MCP launcher 保留，升级前恢复点完整。
- 正式 Pages：17 个文件与当前本地预览构建逐字节一致；本地 Chrome 验证首次引导、检索、完整证据、任务保存刷新、live 阻断、回放和 390px 同源嵌入视口。该视口检查不等于手机实机验收。
- 远端首次失败实际暴露 Windows 只读句柄 fsync、测试未关闭 SQLite、UTF-8 默认编码、退出后资源释放、Mac 临时路径别名与复制链接改写问题；均已修复并定向复验。Linux CI 配置了正确的 Electron sandbox helper 权限。

## 目标验收矩阵

| 对象 | 已有证据 | 本轮完成条件 |
| --- | --- | --- |
| macOS arm64 | Mac 14.8 的 alpha.2 ZIP／DMG、ZIP 直启 21 项及真实旧版升级 8 项通过 | 原生交互与实际失败升级人工核对 |
| macOS Intel x64 | 原生 ZIP／DMG 候选及 ZIP 解压直启 21 项通过 | 实际交互、旧版升级与失败恢复 |
| Windows x64 | 原生 ZIP 直启 21 项，系统／冻结运行时、Job Object 与桌面 CI 通过 | Windows 用户桌面实际交互、旧版升级与失败恢复 |
| 外部 MCP | 三平台桌面 CI 验证 UI 退出后已有与新 SDK 会话可用 | 真实客户端接续 |
| Cursor／Claude Code | 宿主 stdio、配置生成、合成 trace 校验 | 已登录真实客户端同任务 revision、同 unit ID／hash，并继续工作 |
| 原生交互 | 中文路径、换行、组件快捷键验证 | 实际输入法、文件选择／拖拽、高 DPI、多屏与快捷键 |
| 手动升级 | 恢复点、版本门禁、指针升级验证 | 实际旧应用→新应用保留资料、任务、MCP 配置，失败能恢复 |

目标最低 OS 需按实测范围确定。Mac ad-hoc 签名不等于 Developer ID 或公证；Windows 尚无 Authenticode。Alpha 发行说明须保留真实签名状态。

## 公开与发行入口

- 正式公开样例：https://ykontheway.github.io/knowledge-workbench/#home 。部署提交 `45a93f0`，页面版本 alpha.2；后续平台修复未改变公开静态资源。线上文件与浏览器均已核对。
- 开发分支：`aime/d1-workbench-entry`。已推送原本尚未推送的 D18—D28 四个提交和本次修复；最终候选提交为 `e9bf500`，记录与测试标识回填提交独立标识。
- 原生候选流水线 `.github/workflows/alpha-candidates.yml` 在开发分支推送或手动触发时构建，产物保留 30 天。
- 候选 Manifest、应用自身验收与人工验收须绑定相同 `sourceCommit`；Mac 包含 ZIP／DMG，Windows 包含 ZIP。
- 正式下载入口将在发行门禁和人工验收通过后由 GitHub Releases 提供。当前没有把候选自检记为正式发行。
- 反馈：https://github.com/Ykontheway/knowledge-workbench/issues/new/choose 。使用模板提交版本、平台、复现和脱敏诊断。

合并 main、核心 PR #16 和工作台 Release 属于不同交付动作，分别按实际授权与门禁处理。核心 PyPI 0.1.0 已发布，不重复发行。核心 PR #16 本轮只读核对仍 OPEN、未合并，main 仍为 `07ea70b`；发布记录回填需在核心仓库单独核对。

## 本轮流水线

| 检查 | 运行 | 状态 |
| --- | --- | --- |
| 三平台运行时与前端 | [49495416076](https://github.com/Ykontheway/knowledge-workbench/actions/runs/49495416076) | 成功，源码 e9bf500 |
| 三平台生产桌面与独立 MCP | [49495416004](https://github.com/Ykontheway/knowledge-workbench/actions/runs/49495416004) | 成功，源码 e9bf500 |
| 三平台原生候选与安装直启 | [49495416136](https://github.com/Ykontheway/knowledge-workbench/actions/runs/49495416136) | 成功，三平台均完成原生候选构建、安装直启与产物保存 |
| 正式 Pages 发布 | [49492507144](https://github.com/Ykontheway/knowledge-workbench/actions/runs/49492507144) | 成功，公开构建来源 45a93f0 |

完整机器摘要见 [收尾结果](cleanup-results.json)，执行范围和人工剩余项见 [收尾验收](cleanup-acceptance.md)。Windows 桌面 CI 的原始旧标识共 29 项；其中 UI 程序未单独探测 API PID，回填修正为实际执行 28 项，进程清理由 Python Job Object 回归另行覆盖。
