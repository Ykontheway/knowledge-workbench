# D1 开发验收记录

执行日期：2026-11-30。工作台版本：`0.1.0-d1`。Python 包：`knowledge-ykforward[api]==0.1.0`。

D1 的代码与本地验收已完成，验收时尚未指定 GitHub 远端。后续独立仓库的首次推送说明见 [github-first-push.md](github-first-push.md)。当前没有公开站点；Pages 流水线按 D2 开发，首个公开样例体验按 D7 发布。

## 本轮交付

- 复用发行包里的 React 工程，保留快照、回放和业务页面，新增中文工作台首页 `#home` 与连接状态页 `#connection`。
- 默认进入首页，提供样例导航和真实服务入口。首页不提前挂载管理数据读取。
- 检查真实 `/health` 和认证后的管理列表，区分未配置、已连接、离线、未授权、管理读取未就绪和版本不匹配；支持手动重新检查及取消旧请求。
- 本机开发启动器启动匹配版本的 Python 服务与 Vite，使用独立样例库，并在退出时清理自身创建的进程。
- 静态预览使用公开合成样例，关闭本机连接检查和真实更新入口，保留相对资源地址与 hash 路由。
- 保留 Apache-2.0 许可与上游来源，提供根目录运行命令、平台安装说明和冻结依赖锁文件。

访问密钥每次启动随机生成，只通过服务进程环境传递。代理响应和静态产物均检查了凭据边界。样例入口与既有页面的复用，不代表个人资料导入 UI、AI 工具配置和任务交接已经开发完成。

## 实际执行结果

| 检查 | 执行方式 | 结果 |
| --- | --- | --- |
| 冻结依赖安装 | 在 `web/` 执行 `pnpm install --frozen-lockfile` | 通过，沿用上游锁文件，pnpm 12.4.2 |
| 完整检查 | 根目录 `pnpm verify` | 类型检查、三组生成契约检查、541 项测试与生产构建通过；2 项上游实机用例跳过 |
| 静态预览检查 | 根目录 `pnpm verify:preview` | 91 项预览相关测试、预览构建与产物检查通过 |
| 真实 Python 集成 | 设置 `KNOWLEDGE_PYTHON` 后执行 `node scripts/verify-service.mjs` | 中文和空格路径导入、健康与认证读取、断开状态、凭据边界、测试进程退出通过 |
| 本机首页与连接页 | 运行开发启动器后进行页面检查 | 页面及资源加载通过；未发现明显遮挡、溢出或控制台错误 |
| 静态预览视觉 | 静态 HTTP 服务打开 `#home`；切换查询参数及主机名重试 | 中文、图标、导航和样式完整，无明显视觉问题，控制台为空 |
| 静态浏览器网络检查 | 同上 | 检查未捕获网络请求，结果为 `inconclusive / no_network_requests_observed`；未计为通过 |
| 静态 HTTP 资源读取 | 逐个 HTTP 获取 `web/dist-preview/` 全部文件并与磁盘内容核对 | 17 个文件均返回 200，内容一致；此项不替代浏览器网络检查 |
| 开发启动器退出 | 向启动器发送 `SIGTERM`，检查启动器、Python 与 Vite 的 PID 及端口 | 三个进程退出，API 8137 和 Web 5173 端口关闭，Linux 验证通过 |

真实服务、启动退出和静态 HTTP 检查的机器结果分别保存在同目录下的 `d1-service-verification.json`、`d1-launcher-verification.json`、`d1-static-http-verification.json`。

预览产物为 `web/dist-preview/`，共 17 个文件，约 1.3 MB。默认入口是 `#home`，公开回放入口是 `#replay/guide`。构建提示包括主 JavaScript 约 619 KB 及未来 Vite 配置加载写法要求，当前固定版本下未阻断构建；后续按实际性能与升级需求处理。

## 复现体验

需要 Node.js 22.12 或以上及 pnpm 12.4.2。在项目根目录执行：

```sh
pnpm --dir web install --frozen-lockfile
pnpm preview
```

打开终端显示的地址并进入 `#home`。如重新生成产物，先运行 `pnpm build:preview`。

连接真实服务时，按根目录 README 安装 Python 3.11 或以上与 `requirements-local.txt`，设置虚拟环境里的 Python 路径，运行 `pnpm dev:local`。默认 API 端口为 8000，页面端口为 5173。

## 后续验收与发布

目前只在 Linux 隔离环境运行过。macOS / Windows 的说明已经提供，实机起停、进程树清理和内置 Python 原型在 D2 及后续平台工单验证。尚未生成桌面安装包。

静态浏览器网络检查仍需在后续验收中补验。D2 的 Pages 试运行还要验证仓库子路径、刷新和匿名访问；D7 正式公开首周样例体验。

本地仓库工作分支为 `aime/d1-workbench-entry`，D1 验收时没有远端。数据库、虚拟环境、依赖目录、日志和构建产物均被 Git 忽略；发布时只使用 `web/dist-preview/`。交付目录保留预览产物供本地体验，Git 提交保留源码、锁文件与验收记录。
