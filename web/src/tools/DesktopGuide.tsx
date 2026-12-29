import { useState } from "react";
import { TextExport } from "../shared/TextExport";
export function DesktopGuide({ sample }: { sample: boolean }) {
  const [platform, setPlatform] = useState("mac");
  const base = platform === "mac" ? "/opt/knowledge-user-data" : "C:\\KnowledgeUserData";
  const join = (name: string) => base + (platform === "mac" ? "/" : "\\") + name.replaceAll("/", platform === "mac" ? "/" : "\\");
  const config = JSON.stringify({ mcpServers: { knowledge: { type: "stdio", command: join("mcp/launcher/knowledge-runtime" + (platform === "mac" ? "" : ".exe")), args: ["--mcp-installed", "--installation", join("mcp"), "--database", join("libraries/workbench.db"), "--library-id", "d".repeat(64)] } } }, null, 2);
  return <section aria-label="桌面与稳定 MCP 向导" className="space-y-4 rounded-2xl border border-stone-200 bg-white p-6">
    <h3 className="text-lg font-semibold text-primary">桌面使用与稳定 MCP 入口 · D18—D21</h3>
    <p className="text-sm leading-7 text-stone-600">Electron 桌面版加载生产资源，可选择本机文件、管理后台服务。使用包含冻结运行时的桌面资源，首次启动会在应用数据目录准备独立 MCP；外部工具可在 UI 退出后继续读取同一资料库。</p>
    <ol className="list-decimal space-y-2 pl-5 text-sm leading-7 text-stone-600"><li>按仓库桌面说明运行源码，或使用通过对应平台验收的安装候选。macOS/Windows 候选与手动升级已有验证；正式签名、公证和自动更新仍待后续完成，发行状态以当前状态表为准。</li><li>启动桌面版，在连接页检查服务。导入时先停止服务，勾选“允许本次服务导入与任务保存”，再启动；原生选择或拖入文件后逐项载入、提交。</li><li>打开本机“工具接入”，复制实际生成的配置，合并到 Cursor 或 Claude Code 项目配置，再执行各自 MCP 初始化与检索。</li><li>正常退出工作台，再在 AI 客户端调用 search/get_evidence。配置指向稳定 launcher；新运行时使用独立目录，由安装指针选用。已有 MCP 会话保持旧版本，下次启动使用新版本。</li></ol>
    <p className="rounded-xl bg-amber-50 p-4 text-sm leading-7 text-amber-950">{sample ? "公开网页只演示样例和接入步骤，不选择本机文件、不启动服务、不执行 MCP。下方是路径格式示例，不能直接视为本机配置。" : "请使用上方实时生成的配置；下方只展示稳定路径的结构。"} 宿主自检不能代替 Cursor／Claude Code 的真实客户端验收。</p>
    <label className="flex items-center gap-3 text-sm">稳定路径示例平台<select aria-label="稳定路径示例平台" className="rounded-xl border border-stone-200 p-2" value={platform} onChange={e => setPlatform(e.target.value)}><option value="mac">macOS</option><option value="windows">Windows</option></select></label>
    <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-stone-50 p-4 text-xs leading-6">{config}</pre><TextExport label="稳定 MCP 配置示例" content={config + "\n"} filename="knowledge-stable-mcp-example.json" />
  </section>;
}
