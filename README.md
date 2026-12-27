# Sub-Store for Cloudflare Workers

用一个 Cloudflare Worker 运行 [Sub-Store](https://github.com/sub-store-org/Sub-Store) 官方前后端，管理个人订阅、组合订阅和配置文件。部署时自动创建数据存储，无需单独建库。

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/bootell/Sub-Store-Cloudflare-Workers)

## 网页部署

### 1. 生成密钥

用密码管理器生成一串随机字符作为 `BACKEND_TOKEN` 的值，或在本机终端运行 `openssl rand -hex 24`。密钥只允许英文字母、数字、下划线和短横线，首次连接时还要用到，请保存好。

### 2. 创建 Worker

点击文首的 **Deploy to Cloudflare**，按提示连接 GitHub、设置新仓库名称。根据页面显示的字段填写下表中的值。

| 字段 | 填写内容 |
| --- | --- |
| 项目名称 / Worker 名称 | `sub-store` |
| 生产分支和根目录 | 分支 `main`，根目录 `/` |
| 构建命令 | **留空**。若要从首次发布就关闭默认网址，先看[仅使用自定义域名](#仅使用自定义域名) |
| 部署命令 | `npx wrangler deploy`，自动填入的 `npm run deploy` 也可保留 |
| 启用预览构建 | 个人使用可关闭，预览命令保留默认值 |
| Cloudflare Access | 默认跳过，需要时设置[访问限制](#访问限制) |
| API 令牌 | 使用 Cloudflare 自动生成的构建令牌，或复用已有令牌 |
| `BACKEND_TOKEN` | 填入第 1 步的密钥，值里不要加 `/` 或 `#` |

将 **高级设置 → 变量** 留空，点击 **部署**。如果没有 `BACKEND_TOKEN` 输入框，创建 Worker 后再补填。

<details>
<summary>没有密钥输入框，或首次构建提示缺少 BACKEND_TOKEN</summary>

密钥要保存在 Worker 的生产环境。[构建变量](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)仅在构建和发布时可用。

1. 进入 **Workers 和 Pages → sub-store → 设置 → 运行时变量和密钥 → 添加变量**。
2. 选择 **生产**，名称填 `BACKEND_TOKEN`，值填第 1 步的密钥，勾选 **密钥**（Secret），点击 **添加 1 个变量并部署**。
3. 如果首次构建因缺少密钥失败，回到 **部署**，打开失败的 Git 构建，点击 **重试构建**。只保存密钥不会触发重试。

</details>

在 Worker 的 **部署** 页面确认本次构建对应的版本已就绪，流量为 **100%**。到 **域** 页面复制 `workers.dev` 生产网址，或先[绑定自定义域名](#绑定自定义域名)。

### 3. 连接后端

打开生产网址，在「后端连接配置」里先输入一个 `/`，再粘贴密钥，点击 **连接**。

如果没有弹出连接框，或要更换密钥，请用以下地址连接。将 `<HOST>` 和 `<BACKEND_TOKEN>` 分别替换为域名和密钥，去掉尖括号，保留 `#`。

```text
https://<HOST>/api/connect#<BACKEND_TOKEN>
```

连接成功后，当前浏览器会记住这个站点。以后直接打开首页即可，更换浏览器或域名后需重新连接。

在「订阅管理」添加订阅，选择目标客户端并复制链接。**普通订阅链接包含管理密钥，拿到完整链接的人也能修改你的数据。**

<details>
<summary>检查部署结果和接口</summary>

- Worker 设置中，`BACKEND_TOKEN` 显示已加密，`STORE` 绑定到 `SubStore`。
- 「我的」页面显示后端版本。刷新后能再次加载订阅列表，新部署显示「你还没有添加订阅」。
- 在允许访问的网络下，`GET /api/utils/env` 不带密钥返回 `404`。已连接的浏览器请求 `GET /<BACKEND_TOKEN>/api/utils/env` 应返回 `200`，且 JSON 中的 `status` 为 `success`。

请在网页中自行填写密钥。交给 AI 排查时，隐藏请求路径中的密钥，只提供状态码和错误摘要。

</details>

<details>
<summary>订阅和文件路径示例</summary>

以下路径接在生产域名后。名称含特殊字符时，建议直接从前端复制链接。

| 用途 | 路径 |
| --- | --- |
| 单条订阅 | `/<BACKEND_TOKEN>/download/demo?target=ClashMeta` |
| 组合订阅 | `/<BACKEND_TOKEN>/download/collection/group?target=ClashMeta` |
| 配置文件 | `/<BACKEND_TOKEN>/api/file/config.yaml` |

</details>

## 可选配置

### 仅使用自定义域名

要同时保留 `workers.dev`，直接[绑定自定义域名](#绑定自定义域名)即可。若要从首次发布就关闭默认网址和预览网址，将下面一行填入 Cloudflare 的 **构建命令**，部署命令保持不变。

```sh
sed -i '1a "workers_dev": false, "preview_urls": false,' wrangler.jsonc
```

这行命令只修改 Cloudflare 构建环境里的 [wrangler.jsonc](wrangler.jsonc)。如果从本机部署，直接在文件顶层将 [`workers_dev`](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/) 和 [`preview_urls`](https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/) 设为 `false`。文件中已有这两个字段时，请勿再用上述命令重复插入。

只关闭预览构建仍会保留生产网址。若部署成功但日志显示 `No targets deployed`，继续绑定域名即可。

### 绑定自定义域名

以 `sub.example.com` 为例，先确认 `example.com` 已接入当前 Cloudflare 账号，且子域名未被占用。

1. 进入 **Workers 和 Pages → sub-store → 域 → 添加域名**。部分界面显示为 **设置 → 域和路由 → 添加 → 自定义域**。
2. 选择 `example.com`，子域名填 `sub`，环境选 **生产**。若表单只有一个域名输入框，填完整的 `sub.example.com`。
3. 点击 **添加域名**，等待 [Cloudflare 配置 DNS 和证书](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)。用新域名通过 HTTPS 打开首页并连接后端。

如只使用自定义域名，确认 **Production Worker URL** 和 **Preview URL** 均已关闭。

### 访问限制

如需按地区限制访问，同时让订阅客户端免登录更新，可为这个 Worker 配置 [Cloudflare Access](https://developers.cloudflare.com/workers/configuration/cloudflare-access/)。以下示例仅允许中国大陆出口 IP 访问。

1. 在 **Zero Trust → Access 控制 → 策略** 创建[可复用策略](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/)。名称可填 `China Mainland Only`，操作选 **Service Auth**，包含规则选 **Country → China**。
2. 在 **Workers 和 Pages → sub-store → 安全性（Access）** 选择 **所有流量**，关联该策略并点击 **应用 Access**。已有策略也可在创建 Worker 时选用。
3. 使用中国大陆网络检查网页和订阅下载，应无需额外登录。其他地区的请求应被拒绝。使用代理时，以 Cloudflare 识别的出口 IP 为准。

## 常见问题

| 问题 | 处理方法 |
| --- | --- |
| 后端版本旁显示 `Surge` | 这是官方后端识别到的运行接口，无需安装 Surge |
| 首页能打开，后端返回 `404` | 核对生产环境的 `BACKEND_TOKEN`，用当前域名和最新密钥重新连接 |
| 偶发「数据加载失败」，重试能成功 | 在 **我的 → 前端配置 → API 检测超时** 将默认的 `3000` 改为 `10000` 毫秒并保存。只对当前浏览器生效，无需调整「前端请求超时」 |
| 首页、图标也很慢或连接重置 | 换一个网络或代理出口对比。延长检测超时只能减少误报 |
| 订阅客户端收到登录页或 `403` | 核对 [Access 策略](#访问限制)和客户端出口 IP。需要交互登录的策略可能阻止自动更新 |
| 如何发布自己改过的 Fork？ | 文首的[按钮](https://developers.cloudflare.com/workers/platform/deploy-buttons/)默认复制原仓库。进入 [Cloudflare 控制台](https://dash.cloudflare.com/) 的 **Workers 和 Pages → 创建应用程序 → 来自 Git 仓库**，连接自己的 Fork |

## 更新与维护

### 更新官方前后端

普通部署使用 [upstream.json](upstream.json) 锁定的版本。在自己的 GitHub 仓库启用 Actions 后，可选择以下方式检查新版。

- **手动检查**　选择 **Actions → Update Sub-Store → Run workflow**。
- **每周检查（可选）**　在 **Settings → Secrets and variables → Actions → Variables** 新建仓库变量 `AUTO_UPDATE`，值填 `true`。[工作流](.github/workflows/update.yml) 计划每周一北京时间 12:23（UTC 04:23）运行。

两种方式在发现新版且测试通过后都会自动提交新的 `upstream.json`，不会更新 npm 依赖或同步原仓库代码。仓库需允许 Actions 写入目标分支。[Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/) 会在生产分支收到推送后部署，无需向 GitHub 提供 Cloudflare API 令牌。

### 数据与密钥

- **升级与迁移**　先导出备份。更新时沿用原 Worker、`STORE` 绑定和 `default` 实例，删除 Worker 可能同时删除数据。迁移到其他实例时，在新实例中导入备份。
- **密钥丢失或泄露**　在生产环境替换 `BACKEND_TOKEN`，重新连接浏览器并更新客户端订阅地址。旧链接会失效，原有数据保留。
- **备份安全**　官方默认 Gist 备份使用 Base64 编码，解码后可能包含订阅和 Gist 令牌。当前环境不支持官方 age 加密备份。
- **版本回退**　恢复旧版 `upstream.json` 并重新部署可回退程序版本，数据库内容不会随之回退。

<details>
<summary>定时同步远程配置（可选）</summary>

默认关闭。在 [wrangler.jsonc](wrangler.jsonc) 顶层添加 `"triggers": { "crons": ["0 2 * * *"] }` 并重新部署，每天 UTC 02:00 调用 `/api/sync/artifacts`。此任务与 GitHub 版本更新独立运行。

</details>

## 本地开发

使用 Node.js 24 和 npm，在仓库根目录运行 `npm ci` 安装依赖。运行 `npm run dev` 后，从自动生成的 `.dev.vars` 取出密钥，打开 `http://localhost:8787/api/connect#<BACKEND_TOKEN>`。开发数据保存在 `.wrangler/`。

| 命令 | 用途 |
| --- | --- |
| `npm run build:upstream` | 校验并打包官方前后端，部署时自动执行 |
| `npm run check` | TypeScript 类型检查 |
| `npm run bundle` | 在本地预演打包，不发布 |
| `npm test` | 类型检查、打包和本地 workerd 测试 |
| `npm run update && npm test` | 更新并验证官方前后端版本，发布前检查 `upstream.json` 的变化 |

构建需要访问 GitHub Releases 或使用已通过校验的本地缓存。QuickJS 运行环境、SQLite Durable Object 存储和测试方法见[开发指南](DEVELOPMENT.md)。

<details>
<summary>运行环境差异</summary>

后端请求从 Cloudflare 发出。Surge 系统通知、指定代理策略或节点、跳过证书验证均不生效。官方 GitHub 加速地址改写仍可用。图标可以引用外部图片，前端脚本读取的图标库 JSON 仅允许本站和 `https://raw.githubusercontent.com`。

</details>

### 本地部署

安装依赖后，首次部署运行 `npm run deploy:first`，按 Wrangler 提示登录 Cloudflare。脚本会创建 `.secrets/production.json` 并上传其中的 `BACKEND_TOKEN`，用这个密钥连接后端。

后续运行 `npm run deploy` 沿用云端密钥。已有部署时，请勿在新目录里运行 `deploy:first`，否则新生成的密钥会替换原值。

## 许可

适配代码采用 [AGPL-3.0-only](LICENSE)。官方发布包和依赖的来源及许可见[第三方声明](THIRD_PARTY_NOTICES.md)。
