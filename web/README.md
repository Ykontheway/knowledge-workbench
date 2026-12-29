# React 工作台

运行与发布说明统一见 [项目 README](../README.md)。本目录继承 knowledge-ykforward 0.1.0 源码中的 React、TypeScript、Vite 和 Tailwind 工程，已增加 D1 入口、D2 运行诊断、D3 资料库浏览和 D4 单文件导入。

`pnpm dev` 只启动前端；`pnpm build:preview` 输出只读静态样例到 `dist-preview/`；`pnpm verify` 执行类型、契约、测试和构建检查。入口默认为 `#home`，原有快照与回放 hash 路由保留。

`dev/connection-proxy.ts` 和原有管理代理只用于本机开发服务，不随静态构建提供 HTTP 后端。生产本机宿主将在后续工单接入；公开回放页面禁止调用本机管理和变更接口。

`#import?mode=live` 通过 `dev/import-proxy.ts` 连接 D4 导入服务，使用根目录 `pnpm dev:local --enable-import` 启动。`#import?mode=sample` 只展示固定公开文件的已有快照结果；静态构建没有个人文件上传或本机连接。

D5 页面使用新增任务 API 展示服务端状态，选择保留版本／同名跳过，可单独重试可确认未写库的失败；创建与重试均有幂等标识。公开样例增加明确标记的失败、重试与重置演示，演示仅在浏览器内存中运行。

D6 增加 `#search?mode=live|sample`。本机经 `dev/search-proxy.ts` 调用绑定库的只读 lexical / active 接口；默认启动即可使用。公开页面从经过真实检索生成的固定文件读取四条查询结果，没有个人查询输入。结果包括有限段落摘录与来源版本跳转，点击命中可进入 D7 完整证据详情。


D7 新增 `#evidence/<unit UUID>?mode=sample|live&document=<UUID>&checksum=<SHA256>&library=<库ID>`，独立页固定引用读取完整段落与真实版本锚点，再核对文本 SHA-256。`dev/evidence-proxy.ts` 只允许绑定库的 GET 请求，读凭据在代理注入，响应限 2 MiB。详情使用 React 文本节点，不渲染原文 HTML；整篇文档通过 D8 文档详情查看。公开构建内置四个真实生成的样例证据包，禁止 live 深链接。


D8 新增 `#document/<UUID>?mode=sample|live&checksum=<SHA256>&library=<库ID>`。资料列表和证据页可进入完整文档，显示来源、元数据及校验后的全文。`dev/document-proxy.ts` 仅代理本机只读 GET；公开四份快照文档不发本机请求。缺失原文时显示明确提示；历史版本选择在 D9 开发。
