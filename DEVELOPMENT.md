# 开发指南

这个项目让个人在 Cloudflare 上运行官方 Sub-Store。仓库维护站点连接、运行环境、存储和构建流程。订阅、节点、脚本、缓存和备份的业务规则由官方后端维护。

## 程序在哪里运行

[upstream.json](upstream.json) 固定官方前后端版本和 SHA-256。[构建脚本](scripts/prepare.mjs) 校验两个发布包，将官方后端与本站提供的 Surge 接口分别编译成 QuickJS 字节码。

- **浏览器**运行官方前端。构建时仅在生成的首页引入[连接脚本](src/worker-bridge.js)，另生成一个静态连接页。验证密钥后，脚本按官方的 `hostAPI` 格式保存本站地址。首页、脚本和样式由 Workers Static Assets 直接提供。
- **Worker** 处理带密钥的后端请求和前端子页面导航。[入口](src/index.ts) 移除密钥前缀，将请求交给名为 `default` 的 Durable Object。该名称与访问密钥无关。
- **Durable Object** 为每次后端请求创建独立的 QuickJS 环境。QuickJS 是一个执行 JavaScript 的引擎。[运行代码](src/runtime.ts) 先放入请求和[官方认识的函数](src/surge.js)，再启动完整的官方后端。数据保存在 Durable Object 的 SQLite 存储中。

## 以下载订阅为例

1. 客户端访问 `/<BACKEND_TOKEN>/download/demo?target=ClashMeta`。官方后端收到 `/download/demo?target=ClashMeta`。
2. 官方后端通过 `$persistentStore.read` 读取订阅，决定是否需要重新获取内容。适配层按原键名读写存储，兼容已有的字符串和 UTF-8 字节数据。
3. 需要联网时，官方调用 `$httpClient.get`。[网络适配](src/http.ts) 使用 Cloudflare 的 `fetch`，把状态码、响应头和原文交回官方程序。内置 DNS 查询使用同一服务商的域名，以适应 Workers 的[直连 IP 限制](https://developers.cloudflare.com/workers/platform/known-issues/)。
4. 官方解析节点、执行脚本、生成目标格式，调用 `$done` 交出响应。
5. 此时客户端可以收到结果。运行环境继续处理已启动的网络请求、计时器和后续回调，工作完成后释放。乐观缓存的后台刷新也走这个流程，适配层无需识别缓存名称。

## 修改和验证

- 优先使用官方发布包。先对照相同版本和输入，确认差异发生在请求转发、存储、联网还是异步回调。环境缺少能力时，优先在对应接口补齐。
- 避免在入口或存储层复刻官方业务逻辑。升级时用 `npm run update` 更新版本和校验值，再运行 `npm test`。生成目录会在构建时更新。
- 按 [README](README.md#本地开发) 安装依赖。`npm test` 执行类型检查、Wrangler 打包预演和本地 workerd 测试，使用虚构订阅与模拟网络。用例包括[首次连接](tests/bridge.test.mjs)、[官方接口](tests/worker.test.mjs)、[异步刷新](tests/cache.test.mjs)和[域名解析](tests/dns.test.mjs)。
- 本地测试覆盖功能行为。线上资源用量以 [Workers](https://developers.cloudflare.com/workers/platform/limits/) 和 [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/limits/) 实际运行结果为准。
