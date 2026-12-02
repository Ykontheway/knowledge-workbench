# React 工作台

运行与发布说明统一见 [项目 README](../README.md)。本目录继承 knowledge-ykforward 0.1.0 源码中的 React、TypeScript、Vite 和 Tailwind 工程，已增加 D1 入口、D2 运行诊断、D3 资料库浏览和 D4 单文件导入。

`pnpm dev` 只启动前端；`pnpm build:preview` 输出只读静态样例到 `dist-preview/`；`pnpm verify` 执行类型、契约、测试和构建检查。入口默认为 `#home`，原有快照与回放 hash 路由保留。

`dev/connection-proxy.ts` 和原有管理代理只用于本机开发服务，不随静态构建提供 HTTP 后端。生产本机宿主将在后续工单接入；公开回放页面禁止调用本机管理和变更接口。

`#import?mode=live` 通过 `dev/import-proxy.ts` 连接 D4 导入服务，使用根目录 `pnpm dev:local --enable-import` 启动。`#import?mode=sample` 只展示固定公开文件的已有快照结果；静态构建没有个人文件上传或本机连接。
