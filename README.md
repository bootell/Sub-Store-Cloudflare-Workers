# Sub-Store for Cloudflare Workers

在一个 Cloudflare Worker 上部署个人版 [Sub-Store](https://github.com/sub-store-org/Sub-Store)。官方前端由 Workers Static Assets 托管，官方后端通过 QuickJS 运行。一个 SQLite Durable Object 保存数据，无需单独部署前端或创建数据库。

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/bootell/Sub-Store-Cloudflare-Workers)

使用上方按钮部署时，Cloudflare 会将原项目的公开仓库复制到你的 Git 账户，并部署到你的 Cloudflare 账户。无需提前 Fork、克隆或修改 README。详见 [Cloudflare 部署按钮说明](https://developers.cloudflare.com/workers/platform/deploy-buttons/)。

## 首次部署

### 从 Cloudflare 网页部署

1. 运行 `openssl rand -hex 24` 生成 `BACKEND_TOKEN`，保存到密码管理器。手动设置时可用字母、数字、下划线和短横线。
2. 点击上方按钮，设置新仓库和 Worker 的名称，填入 `BACKEND_TOKEN`。如果未显示输入框，在 Worker 的 **Settings → Variables and Secrets** 中添加同名 Secret。
3. 将 **Build command** 留空，**Deploy command** 使用 `npm run deploy`。Wrangler 会根据 [wrangler.jsonc](wrangler.jsonc) 自动构建并创建绑定。已有的 Workers Builds 项目若设置了 `npm run build`，升级时请清空该构建命令。
4. 打开 `https://你的域名/api/connect#<BACKEND_TOKEN>`，替换整个占位符并保留 `#`。验证成功后，浏览器会保存本站后端地址并进入官方前端。此后直接打开首页即可。

### 部署自己的 Fork

Fork 后，按钮仍指向原项目。要部署自己的改动，可通过 [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/) 直接连接你的仓库，按上文设置 `BACKEND_TOKEN` 和构建命令。Worker 名称填写 `sub-store`，与 [wrangler.jsonc](wrangler.jsonc) 中的 `name` 一致。

只有希望其他人通过按钮部署你的 Fork 时，才需要把按钮的 `url` 参数改为你的公开仓库地址。

### 从本地部署

使用 Node.js 24 和 npm，在项目根目录执行以下命令。

```sh
npm ci
npm run deploy:first
```

Wrangler 会在需要时引导登录。首次部署会生成 `.secrets/production.json`，并将其中的 `BACKEND_TOKEN` 作为 Secret 上传。按「从 Cloudflare 网页部署」第 4 步连接。

后续发布执行 `npm run deploy`，沿用云端密钥。`deploy:first` 仅用于首次部署或失败重试。另一台电脑上生成的新密钥会替换原值。

## 使用

管理、下载和文件接口共用一个 `BACKEND_TOKEN`。

| 用途 | 地址 |
| --- | --- |
| 首次连接或更换浏览器 | `https://你的域名/api/connect#<BACKEND_TOKEN>` |
| 日常管理 | `https://你的域名/` |
| 单条订阅 | `https://你的域名/<BACKEND_TOKEN>/download/订阅名?target=ClashMeta` |
| 组合订阅 | `https://你的域名/<BACKEND_TOKEN>/download/collection/组合名?target=ClashMeta` |
| 配置文件 | `https://你的域名/<BACKEND_TOKEN>/api/file/文件名` |

可直接在官方前端复制链接。订阅处理、脚本、缓存、备份导入导出和数据迁移均由所选版本的官方后端执行。界面中的 `Surge` 表示后端识别到的运行接口，无需安装 Surge。

### 运行环境差异

- 后端请求从 Cloudflare 发出。设置中的 Surge 代理策略、指定节点和跳过证书验证均不生效。官方的 GitHub 加速地址改写仍可用。
- 当前运行环境不提供 Surge 系统通知，也缺少官方 age 加密备份所需的流式接口。默认 Gist 备份使用 Base64 编码，解码后可能包含订阅和 Gist 令牌。
- 订阅和文件的图标可以直接填写其他网站的图片地址，图片来源遵循浏览器默认规则。前端用脚本读取的图标库 JSON 列表与后端 API 共用连接策略，仅允许本站和 `https://raw.githubusercontent.com`。

### 从旧版迁移或更换密钥

- 使用原 Worker、原 `STORE` 绑定和已有的 Durable Object。升级双密钥版本时，先在云端新增 `BACKEND_TOKEN`，再部署新代码。原有订阅和配置继续保存在同一个实例中。
- 更新密钥后，用新连接地址重新连接浏览器，并在客户端更新订阅地址。确认切换完成后可移除旧版的 `ADMIN_TOKEN` 和 `DOWNLOAD_TOKEN`。
- 如果本机的 `.dev.vars` 或 `.secrets/production.json` 仍为旧格式，将旧文件移出项目，再使用对应的初始化命令。脚本不会覆盖已有文件。

## 版本升级

[upstream.json](upstream.json) 固定两个官方发布包的版本及 SHA-256。普通构建只下载锁定的文件，每次都校验内容，校验失败即停止。

- **手动升级**　运行 `npm run update && npm test`。检查 `upstream.json` 的变更后，再通过 Workers Builds 或 `npm run deploy` 发布。
- **可选自动升级**　在 GitHub 仓库的 **Settings → Secrets and variables → Actions → Variables** 新增 `AUTO_UPDATE=true`。工作流每周一北京时间 12:23（UTC 04:23）检查一次，也可手动运行 **Update Sub-Store**。无更新时跳过构建和提交。有更新时先下载校验、运行测试，通过后只提交 `upstream.json`。仓库需允许 Actions 写入目标分支。连接了 [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/) 的生产分支会随提交发布，无需向 GitHub 提供 Cloudflare API Token。
- **回退**　将 `upstream.json` 恢复到上一次测试通过的版本后重新部署。版本回退不会恢复数据库。

## 定时同步

可在 [wrangler.jsonc](wrangler.jsonc) 顶层添加 `"triggers": { "crons": ["0 2 * * *"] }` 并重新部署。示例每天 UTC 02:00 调用官方 `/api/sync/artifacts` 同步远程配置。默认未启用。

## 本地开发

```sh
npm ci
npm run dev
```

首次启动自动生成 `.dev.vars`，使用其中的密钥访问 `http://localhost:8787/api/connect#<BACKEND_TOKEN>`。本地开发数据保存在 `.wrangler/`。

为避免在终端打印含密钥的请求路径，开发命令默认只显示 Wrangler 警告和错误，启动时可能看不到端口提示。可用 `npm run dev -- --port 8790` 指定端口。架构、开发原则和测试方法见 [开发指南](DEVELOPMENT.md)。

| 命令 | 用途 |
| --- | --- |
| `npm run build:upstream` | 校验官方发布包，编译 QuickJS 字节码，解压前端 |
| `npm run check` | TypeScript 严格类型检查 |
| `npm run bundle` | Wrangler 预演部署，产物写入 `dist/` |
| `npm test` | 类型检查、预演部署，在本地 workerd 中测试打包产物 |

测试使用虚构订阅，出站请求由 Miniflare 模拟。构建时需要访问 GitHub Releases 或有校验通过的本地缓存。`public/`、`vendor/`、`dist/` 和 `.cache/` 是生成目录，构建会重新生成前端目录。

## 许可

本仓库的适配代码使用 [AGPL-3.0-only](LICENSE)。官方发布包和依赖的来源及许可见 [第三方声明](THIRD_PARTY_NOTICES.md)。
