# D2 运行环境诊断与公开试发布

执行日期：2026-12-01。前端版本：`0.1.0-d2`。Python 包保持 `knowledge-ykforward[api]==0.1.0`。

状态：D2 开发与指定平台原型验证完成，Pages 样例试发布已上线。静态页面的自动浏览器网络检查仍未得到确定结果，已保留该限制；独立 HTTP 与视觉检查通过。

## 实现与证据

连接页新增实际管理读取与零字符预算的 lexical 上下文调用。管理可读时仍可能检索不可用；无法确认的能力显示“未验证”。Python、平台、架构、FTS5 和 MCP 依赖来自启动时诊断，外部服务所属运行时不会凭服务版本推断。MCP 依赖可导入不代表客户端已完成接入。

运行时诊断只返回白名单字段，不返回环境变量、路径或原始异常。FTS5 在内存数据库建表、写入并匹配；修改运行时后需要重启以取得新结果。

PyInstaller 固定为 6.16.0，生成包含 Python、Knowledge 与 HTTP 依赖的目录小样。验证时把 PATH 换成不含系统 Python 的隔离路径，再直接执行打包程序进行诊断、导入与服务启动。各平台在自身运行器构建；这项检查不等同于目标最低 OS 上的桌面安装验证。

首次小样启动发现 `pkg_resources` 的 `backports` 动态依赖遗漏；加入固定版本 `backports.tarfile` 并显式收集该模块后重跑实际验证。类似问题在 PyInstaller 项目有记录，本轮修复以自身运行结果为准。::cite[132]

启动器拒绝重复占用端口，保留原有服务；POSIX 使用所属进程组，Windows 使用启动器创建的 PID 及其进程树。测试使用独立临时库，检查中文路径、管理/检索、停止后端口关闭及在原端口再次启动。

## 本地验证

- `pnpm verify`：551 项测试通过，2 项上游实机测试跳过；类型、生成契约与生产构建通过。
- 能力与连接页专项：21 项通过；完整检查已包含后续新增的页面断言。
- 系统 Python 真实验证：Linux x64，Python 3.11.15，FTS5、中文与空格路径导入、管理与上下文、重复启动、停止和原端口重启通过。
- 无 Knowledge 包的 Python 环境返回 `blocked / package: missing`，没有把 FTS5 可用误报为服务就绪。
- 工作流通过 Actionlint 1.7.7 静态检查。

- 打包小样真实验证：Linux x64，`frozen: true`，隔离 PATH，FTS5、导入、服务能力、重复启动与起停通过。
- `pnpm verify:preview`：91 项预览测试与产物检查通过，17 个静态文件完整。
- 本机诊断页：页面与资源加载通过，无明显溢出、遮挡或控制台错误。
- 本地静态诊断页：视觉正常；自动浏览器网络检查仍为 `inconclusive / no_network_requests_observed`，不计为通过。独立 HTTP 入口、资源、字体、回放与 hash 刷新检查通过；部署后继续补验。

首轮远端验证中，三平台的系统 Python 与打包运行时实际起停均通过。产物保存阶段发现 Windows 默认编码不能写入中文清单，以及隐藏目录被上传步骤过滤；清单改为显式 UTF-8，归档改为非隐藏的 `verification/runtime-samples/`，随后重跑三平台流水线并全部通过。

Linux 上另以 `SIGTERM` 停止本次开发启动器，启动器、Python 与 Vite 均退出，8137 与 5173 端口关闭。三平台 CI 通过启动器的标准输入停止命令验证正常退出；桌面 IPC、崩溃与外部 MCP 进程隔离继续按后续工单开发。

## 远端验证与 Pages

`d2-runtime.yml` 在 Linux、macOS 与 Windows 上分别验证系统 Python 和打包程序。实际记录保存在对应 CI artifact，测试小样另以 tar.gz 与 SHA-256 清单保存。流水线产物不是正式安装包。

最终流水线 [46566415679](https://github.com/Ykontheway/knowledge-workbench/actions/runs/46566415679) 为 success，验证提交为 `e1e67f1863111972f467c504e60c58c909241b9e`。各平台均完成系统 Python 和隔离 PATH 下的打包运行时测试：

| 实际运行器平台 | Node | Python | 系统运行时 | 打包运行时 | 小样下载与清单 |
| --- | --- | --- | --- | --- | --- |
| macOS arm64 | 22.23.4 | 3.11.9 | 通过 | 通过 | SHA-256、UTF-8 清单与入口文件通过 |
| Windows x64 | 22.23.4 | 3.11.9 | 通过 | 通过 | SHA-256、UTF-8 清单与 `.exe` 入口通过 |
| Linux x64 | 22.23.4 | 3.11.18 | 通过 | 通过 | SHA-256、UTF-8 清单与执行权限通过 |

已实际下载三个运行时小样并核对 SHA-256、入口文件与非 Windows 的执行权限。六份平台运行记录、三个小样清单及 Pages HTTP 检查的持久副本见 [d2-ci-verification.json](d2-ci-verification.json)。CI 下载产物有保留期限，完整小样可按构建说明重新生成。

本轮 macOS 验证来自 GitHub arm64 运行器；未在用户当前 Node 18 的 Mac 上安装或修改开发工具链，也未验证 Intel Mac 或约定的最低系统版本。Windows 验证来自 GitHub x64 运行器，不等同于桌面安装与升级验收。

`pages-trial.yml` 只发布 `web/dist-preview/` 的合成样例，检查匿名访问、仓库子路径、字体与回放资源、hash 路由刷新。试发布使用 `github-pages` 环境与同次构建的产物；环境保护规则应限制允许部署的分支。该做法依据 GitHub 官方自定义 Pages 工作流说明。::cite[109]

Pages 首次试发布 [46565575285](https://github.com/Ykontheway/knowledge-workbench/actions/runs/46565575285) 已成功，部署提交为 `b753b3212f2726369c1e82cf59c38c941c624a71`。试运行地址为 [Knowledge Workbench](https://ykontheway.github.io/knowledge-workbench/)。匿名 HTTP、资源/字体、回放数据、子路径和 hash 刷新通过；公开诊断页与回放页视觉正常、无控制台错误，自动浏览器网络检查仍为 `inconclusive`，不计为通过。

原核心仓库的 PR #16、`main`、PyPI 与 Release 不在本次 D2 执行范围。新前端仓库的 `main` 仍保留 D1 基线，D2 在现有工作分支开发；正式首周检索→证据流程按 D7 完成。

## 下一日入口

D3 开发真实来源/文档列表适配与公开快照浏览，复用本轮诊断结果决定是否可进入本机数据读取。桌面宿主、目标最低 OS、崩溃恢复、签名、公证、安装和升级继续按后续平台工单验证。
