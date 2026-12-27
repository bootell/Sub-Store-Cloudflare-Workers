import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { unzipSync } from 'fflate'
import { CompileFlags, QuickJS } from 'quickjs-wasi'
import { pins, release } from './releases.mjs'

const [backend, frontend] = await Promise.all([release('backend'), release('frontend')])
const wasm = await readFile(new URL(import.meta.resolve('quickjs-wasi/quickjs.wasm')))
const compiler = await QuickJS.create({ wasm })
try {
  await mkdir('vendor', { recursive: true })
  // 编译和运行使用同一版本的 QuickJS。构建时不执行上游代码。
  const code = compiler.compile(
    backend.toString('utf8'),
    'sub-store.min.js',
    0,
    CompileFlags.STRIP_SOURCE,
  )
  await writeFile('vendor/backend.bin', code)
  const host = await readFile('src/surge.js', 'utf8')
  await writeFile('vendor/surge.bin', compiler.compile(host, 'surge.js'))
} finally {
  compiler.dispose()
}

const assets = unzipSync(frontend, {
  filter: ({ name }) => !name.endsWith('/') && !/\.(gz|br)$/.test(name),
})
// 仅在生成的站点入口引入同源连接脚本。首页和连接页均可静态提供。
const bridge = '<script src="/worker-bridge.js?v=2"></script>'
const html = new TextDecoder().decode(assets['dist/index.html'])
if (!html.includes('<head>')) throw new Error('未找到官方前端入口 <head>')
assets['dist/index.html'] = new TextEncoder().encode(html.replace('<head>', '<head>' + bridge))
await rm('public', { recursive: true, force: true })
for (const [name, bytes] of Object.entries(assets)) {
  if (
    !name.startsWith('dist/') ||
    name.includes('\\') ||
    name.split('/').some(p => !p || p === '..' || p === '.')
  ) {
    throw new Error(`前端压缩包路径无效 ${name}`)
  }
  const path = 'public/' + name.slice(5)
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, bytes)
}
await copyFile('src/worker-bridge.js', 'public/worker-bridge.js')
await mkdir('public/api', { recursive: true })
await writeFile(
  'public/api/connect.html',
  '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>Sub-Store</title>' +
    '<body>正在连接 Sub-Store…' + bridge + '</body></html>',
)
// 官方 Service Worker 回源读取 /index.html 时，默认的 307 会让子页面导航失败。
await writeFile('public/_redirects', '/index.html / 200\n')

// 官方前端动态编译模板，脚本仍从本站加载。内置图标列表从 GitHub Raw 读取。
await writeFile(
  'public/_headers',
  `/*
  Content-Security-Policy: connect-src 'self' https://raw.githubusercontent.com; script-src 'self' 'unsafe-eval'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
/
  Cache-Control: no-store
/index.html
  Cache-Control: no-store
/api/connect
  Cache-Control: no-store
/worker-bridge.js
  Cache-Control: no-store
`,
)
console.log(`Sub-Store ${pins.backend.version}，前端 ${pins.frontend.version}，已校验 SHA-256`)
