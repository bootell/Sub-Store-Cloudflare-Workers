# 第三方声明

本仓库提供 Cloudflare 适配代码。构建脚本按 [upstream.json](upstream.json) 中的版本和 SHA-256 获取官方发布包。上游项目的版权和许可归各自权利人所有。

| 组件 | 用途 | 来源与许可 |
| --- | --- | --- |
| Sub-Store | 官方后端 `sub-store.min.js`，构建时编译为字节码 | [源码及发布版本](https://github.com/sub-store-org/Sub-Store) · [AGPL-3.0](https://github.com/sub-store-org/Sub-Store/blob/master/LICENSE) |
| Sub-Store-Front-End | 官方前端 `dist.zip`，解压后作为静态资源 | [源码及发布版本](https://github.com/sub-store-org/Sub-Store-Front-End) · [GPL-3.0](https://github.com/sub-store-org/Sub-Store-Front-End/blob/master/LICENSE) |
| quickjs-wasi | QuickJS 的 WebAssembly 运行环境和扩展 | [源码](https://github.com/vercel-labs/quickjs-wasi) · MIT |
| QuickJS-NG | quickjs-wasi 内置的 JavaScript 引擎 | [源码](https://github.com/quickjs-ng/quickjs) · MIT |

构建和测试依赖的确切版本见 [package-lock.json](package-lock.json)。上游发布包中的其他组件保留各自许可。

## quickjs-wasi

```text
MIT License

Copyright (c) 2026 Vercel, Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

## QuickJS-NG

```text
The MIT License (MIT)

Copyright (c) 2017-2026 Fabrice Bellard
Copyright (c) 2017-2024 Charlie Gordon
Copyright (c) 2023-2026 Ben Noordhuis
Copyright (c) 2023-2026 Saúl Ibarra Corretgé

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL
THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```
