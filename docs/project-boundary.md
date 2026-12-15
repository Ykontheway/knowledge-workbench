# 独立前端项目与 Knowledge 核心的关系

本文保留历史接续记录；当前推送、平台与发行状态统一见 [current-status.md](current-status.md)。

## 名称与职责

| 项目 | 名称 | 职责 |
| --- | --- | --- |
| Python 核心仓库 | `Ykontheway/knowledge` | Knowledge 核心、CLI、HTTP API、MCP 及 Python 发行 |
| 已发布 Python distribution | `knowledge-ykforward==0.1.0` | 本机安装依赖，Python 要求为 3.11 或以上 |
| Python 导入与命令 | `knowledge`；`knowledge`、`knowledge-mcp` | 保持上游现有命名 |
| 独立前端仓库目标 | `Ykontheway/knowledge-workbench` | Web 工作台、公开样例体验及后续桌面宿主 |
| 当前前端版本 | `0.1.0-alpha.2` | 独立记录每日前端增量，不代表 Python 包的新版本 |

前端可以单独安装依赖并构建公开样例。连接真实资料库时安装 `requirements-local.txt` 指定的已发布 Python 包；D1 不要求把核心仓库的 `main` 合并到任何新分支。

## 上游发布事实与源码来源

根据 D1 接续信息，`knowledge-ykforward==0.1.0` 已于 2026-11-25 发布。此前核验的 PyPI 文件元数据也记录了该日期；D1 读取公开 PR 页面时 PR #16 仍为 OPEN。其他上游提交与流水线状态引用接续信息，不视为 D3 重新执行发行验证。

上游发行源码对应提交为 `206491a555fc282b9bedbf434428440bcd43ebf9`。前端复用发行包的 `web/` 与 `demo/`，并保留 Apache-2.0 LICENSE 和 NOTICE；没有复制上游完整 Git 历史。

D1 已完成独立前端推送，D2 已完成三平台原型验证与前端 Pages 样例试发布。D3 已推送开发分支，通过三平台验证并更新前端 Pages；尚未合并前端 main，未执行上游 PR #16 合并、GitHub Release 或 PyPI 发布。上游 README、CHANGELOG、迁移与发布说明的发布记录回填，仍是核心仓库的单独后续任务。

D4 已推送并通过 Linux x64、macOS arm64 和 Windows x64 的实际系统／打包运行时验证。D3、D4 的历史验收记录保持原样。

D5 已推送导入记录、重复策略与单项重试，三平台系统／打包运行时和每平台 31 项 Python 测试均通过，公开 GitHub Pages 已更新为 D5。任务状态和上传字节存于工作台独立 `jobs.sqlite3`，不修改 Python distribution 或核心数据库 schema。原生文件选择、最低 OS 与桌面安装包仍待验收，CI 未安装 MCP 可选依赖，不作为 AI 客户端接入验收。

## 本机使用与后续升级

D6 工作台新增固定 lexical / active 检索接口，使用原包 `KnowledgeLibrary.search`，不修改 Python distribution 或核心 schema。查询使用读凭据，默认只读启动可用；公开预览只回放四条预置查询。D6 已推送开发分支，三平台各 39 项 Python 测试、系统／打包运行时和 Pages 验收通过。AI 客户端配置和桌面分发按后续工单推进。

D7 新增完整段落证据，复用原包 `ManagementService.evidence` 的历史校验，并在工作台只读扩展中返回来源与版本信息。固定引用不读取 latest；不修改 Python distribution 或核心 schema。D7 本地 Linux 系统与打包运行时通过，D7 于 2026-12-09 随 D8 推送，macOS／Windows 能力在 D8 CI 中一并验证，正式 Pages 已更新为 D8。

从新前端仓库运行时，先安装 `web/` 的冻结依赖，再按根目录 README 安装 Python 运行时。默认启动器使用自身的 `.knowledge/workbench-demo.db`；如连接已有库，显式指定已存在且 schema 已准备的数据库路径。服务默认只读打开数据库，启动时不建表、不迁移、不回填 FTS；D4 以 `--enable-import` 显式启用独立写连接，并保存数据库旁的原文副本。工作台扩展 API 由独立运行时提供，Python distribution 保持 0.1.0。

未来升级 Python 包时，同步检查连接状态版本契约、`requirements-local.txt`、服务启动器、真实集成验证与文档，完成隔离库验证后再接入用户资料。前端版本与 Python 包版本分别管理。

当前不创建新的 PyPI 项目。若以后另行开发需要 Python 发行的新项目，必须使用独立包名、工作流和发布权限，不沿用 `knowledge-ykforward` 的发行配置。

D11 新增上下文预览，直接复用 `KnowledgeLibrary.build_context`，固定 lexical / active 与字符预算。公开 16 组回放在隔离库中生成，个人查询只用于本机。D9—D11 已一起推送当前开发分支，正式 Pages 为 D11；三平台各 79 项 Python 测试和六份系统／打包运行时各 38 项检查通过。复制下载、任务交接与真实 AI 客户端接入按后续工单进行。


D8 在独立工作台中补充完整文档详情，复用原包只读元数据，依据已保存知识单元还原全文并核对文档 checksum；不修改 Python 包或核心 schema。缺失内容时不从当前文件替代旧版本。本轮 D7／D8 已一起推送，三平台各 55 项 Python 测试、系统／打包运行时与正式 Pages 通过，远端结果见 D8 验收记录。

D12 在浏览器内复制和下载已校验的上下文 Markdown，原文及引用版本保留；无新增 HTTP API、Python 依赖或核心库写入。本轮仅本地开发与临时公开样例验收，正式 GitHub Pages 仍为 D11，真实 AI 客户端使用按后续工单验收。

D13 增加任务编辑与恢复：本机持久日志／Markdown、稳定来源索引、版本冲突保护；样例仅在此站点当前浏览器保存并可重置。写入沿用 --enable-import 的服务授权。真实另一 KnowledgeLibrary 会话检索在隔离库验证；D14 决策与交接、D15 客户端配置及 D16／D17 真实跨客户端验证继续后续开发。D13 仅本地开发和临时预览，三平台 CI 须在后续推送时验证。
