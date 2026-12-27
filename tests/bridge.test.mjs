import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const bridge = readFileSync('public/worker-bridge.js', 'utf8')

test('启动官方前端之前清除地址中指定的后端和分享服务器，保留其他参数', () => {
  const location = new URL(
    'https://worker.test/subs?api=https://example.org&api=x&magicpath=abc&shareBaseUrl=https://example.org&tab=files#view',
  )
  const history = {
    replaceState(state, title, url) {
      location.href = url
    },
  }
  runInNewContext(bridge, { URL, location, history })
  assert.equal(location.href, 'https://worker.test/subs?tab=files#view')
})

test('用单个密钥连接本站，验证成功后按官方格式保存地址', async () => {
  const token = 'local-test-credential-placeholder'
  const location = new URL('https://worker.test/api/connect#' + token)
  const history = {
    replaceState(_, title, path) {
      location.href = new URL(path, location)
    },
  }
  const saved = new Map()
  const localStorage = { setItem: (k, v) => saved.set(k, v), removeItem: k => saved.delete(k) }
  const calls = []
  const fetch = async (url, options) => {
    calls.push([url, options.redirect, location.href])
    return Response.json({ status: 'success' })
  }
  location.replace = path => {
    location.href = new URL(path, location)
  }
  runInNewContext(bridge, { URL, location, history, localStorage, fetch })
  await new Promise(resolve => setImmediate(resolve))
  const url = 'https://worker.test/' + token
  assert.deepEqual(calls, [[url + '/api/utils/env', 'error', 'https://worker.test/api/connect']])
  assert.deepEqual(JSON.parse(saved.get('hostAPI')), {
    current: 'Cloudflare',
    apis: [{ name: 'Cloudflare', url }],
  })
  assert.equal(location.href, 'https://worker.test/')
})

test('无效密钥不会覆盖现有连接', async () => {
  const location = new URL('https://worker.test/api/connect#another-wrong-credential')
  const history = { replaceState() {} }
  const document = { body: {} }
  let changed = false
  const localStorage = { setItem: () => { changed = true } }
  const fetch = async () => new Response(null, { status: 404 })
  runInNewContext(bridge, { URL, location, history, localStorage, fetch, document })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(changed, false)
  assert.match(document.body.textContent, /连接失败/)
})
