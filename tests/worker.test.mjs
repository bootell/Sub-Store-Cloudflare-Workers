import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { Miniflare } from 'miniflare'
import { readFileSync } from 'node:fs'
import {
  createWorker,
  workerOptions,
  base,
  origin,
  token,
  local,
  remote,
  json,
  requests,
  script,
} from './fixture.mjs'

const pins = JSON.parse(readFileSync('upstream.json', 'utf8'))
const worker = createWorker()
after(() => worker.dispose())
const send = (path, options) => worker.dispatchFetch(base + path, options)

async function api(path, options, status = 200) {
  const response = await send('/api/' + path, options)
  const data = await response.json()
  assert.equal(response.status, status, JSON.stringify(data.error ?? data.message))
  assert.equal(data.status, 'success')
  return data.data
}

test('静态首页、连接入口和前端子路由均可访问，应用版本与锁定包一致', async () => {
  const entry = await worker.dispatchFetch(origin + '/api/connect')
  assert.equal(entry.status, 200)
  assert.equal(entry.headers.has('set-cookie'), false)
  const connect = await entry.text()
  assert.match(connect, /worker-bridge\.js/)
  assert.ok(!connect.includes(token))
  const page = await worker.dispatchFetch(origin + '/')
  assert.equal(page.status, 200)
  const directives = page.headers.get('content-security-policy').split(/;\s*/)
  // 图标列表由脚本读取，普通图片沿用浏览器默认加载规则。
  assert.ok(!directives.some(rule => /^(img-src|default-src)\b/.test(rule)))
  assert.ok(directives.includes("connect-src 'self' https://raw.githubusercontent.com"))
  assert.ok(directives.includes("script-src 'self' 'unsafe-eval'"))
  assert.equal(page.headers.get('referrer-policy'), 'no-referrer')
  const html = await page.text()
  assert.ok(html.includes(`name="version" content="${pins.frontend.version}"`))
  assert.equal(html.includes(token), false)
  assert.ok(
    html.indexOf('worker-bridge.js') > 0 &&
      html.indexOf('worker-bridge.js') < html.indexOf('src="/index.js"'),
  )
  assert.equal((await worker.dispatchFetch(origin + '/index.js')).status, 200)
  for (const path of ['/subs', '/settings/api']) {
    const refresh = await worker.dispatchFetch(origin + path, {
      headers: { 'Sec-Fetch-Mode': 'navigate' },
    })
    assert.equal(await refresh.text(), html)
  }
  const env = await api('utils/env')
  assert.equal(env.backend, 'Surge')
  assert.equal(env.version, pins.backend.version)
})

test('官方 Service Worker 缓存未命中时，/index.html 直接返回首页，不重定向', async () => {
  const home = await worker.dispatchFetch(origin + '/')
  const html = await home.text()
  for (const path of ['/index.html', '/index.html?rev=1']) {
    const response = await worker.dispatchFetch(origin + path, { redirect: 'manual' })
    assert.equal(response.status, 200, path)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.equal(response.headers.get('content-security-policy'), home.headers.get('content-security-policy'))
    assert.equal(await response.text(), html)
  }
})

test('未配置或使用错误路径时无法进入后端，所有官方路由共用一个前缀', async t => {
  for (const path of ['/api/subs', '/download/demo', '/share/sub/demo', '/' + token + '-other/api/subs']) {
    const response = await worker.dispatchFetch(origin + path, { headers: { 'Sec-Fetch-Mode': 'navigate' } })
    assert.equal(response.status, 404)
  }
  const unconfigured = createWorker('')
  t.after(() => unconfigured.dispose())
  assert.equal((await unconfigured.dispatchFetch(base + '/api/subs')).status, 404)
  const invalid = 'invalid/segment'
  await unconfigured.setOptions(workerOptions(invalid))
  assert.equal((await unconfigured.dispatchFetch(origin + '/' + invalid + '/api/subs')).status, 404)
})

test('本站与代理认证头不进入处理脚本，普通业务头保持原样', async () => {
  const process = [script('function operator(p){p[0].name=JSON.stringify($request.headers)}')]
  const request = json({ ...local, process })
  const privateHeaders = {
    Cookie: 'session=fixture',
    Referer: base + '/',
    Authorization: 'Bearer fixture',
    'Proxy-Authorization': 'Basic fixture',
    'Cf-Access-Jwt-Assertion': 'fixture-assertion',
    'CF-Access-Authenticated-User-Email': 'test@example.org',
    'CF-Access-Client-Id': 'fixture-id',
    'CF-Access-Client-Secret': 'fixture-secret',
  }
  Object.assign(request.headers, privateHeaders, { 'X-Client-Name': 'test-client' })
  const result = await api('preview/sub', request)
  const headers = new Headers(JSON.parse(result.processed[0].name))
  for (const name of Object.keys(privateHeaders)) assert.equal(headers.has(name), false, name)
  assert.equal(headers.get('X-Client-Name'), 'test-client')
})

test('轮换密钥后原地址失效，个人存储不变', async t => {
  const instance = createWorker()
  t.after(() => instance.dispose())
  const saved = await instance.dispatchFetch(base + '/api/subs', json(local))
  assert.equal(saved.status, 201)
  const rotated = 'Rotated_Test-01'
  await instance.setOptions(workerOptions(rotated))
  assert.equal((await instance.dispatchFetch(base + '/api/subs')).status, 404)
  const result = await instance.dispatchFetch(origin + '/' + rotated + '/api/sub/demo')
  assert.equal((await result.json()).data.content, local.content)
})

test('创建和修改订阅、组合下载、备份、删除和恢复', async () => {
  await api('subs', json(local), 201)
  await api('sub/demo', json({ displayName: '测试订阅' }, 'PATCH'))
  assert.equal((await api('sub/demo')).displayName, '测试订阅')
  const download = await worker.dispatchFetch(base + '/download/demo?target=ClashMeta')
  assert.equal(download.status, 200)
  assert.match(download.headers.get('cache-control'), /no-store/)
  assert.match(await download.text(), /proxies:[\s\S]*hk\.example\.org[\s\S]*jp\.example\.org/)
  await api('collections', json({ name: 'combined', subscriptions: ['demo'] }), 201)
  assert.match(
    await (await worker.dispatchFetch(base + '/download/collection/combined?target=ClashMeta')).text(),
    /jp\.example\.org/,
  )
  for (const path of ['/api/sub/demo?raw=true', '/api/collection/combined?raw=true']) {
    const raw = await send(path)
    assert.equal(raw.status, 200)
    assert.equal(raw.headers.get('content-type'), 'application/json')
    await raw.json()
  }
  const backup = await send('/api/storage')
  assert.equal(backup.headers.get('content-type'), 'application/json')
  assert.match(backup.headers.get('content-disposition'), /attachment/)
  const content = Buffer.from(await backup.text()).toString('base64')
  await api('sub/demo', { method: 'DELETE' })
  assert.deepEqual(await api('subs'), [])
  await api('storage', json({ content }))
  assert.equal((await api('sub/demo')).content, remote)
  assert.deepEqual((await api('collection/combined')).subscriptions, ['demo'])
})

test('无正文 GET 保留 Content-Type，订阅脚本可以读取原值', async () => {
  const process = [script('function operator(p){p[0].name = "received-" + $request.headers["content-type"]}')]
  await api('subs', json({ ...local, name: 'header', process }), 201)
  const response = await send('/download/header?target=ClashMeta', {
    headers: { 'Content-Type': 'text/plain' },
  })
  assert.equal(response.status, 200)
  assert.match(await response.text(), /received-text\/plain/)
})

test('无正文 DELETE 声明 JSON 时由官方解析，解析失败保留订阅', async () => {
  await api('subs', json({ ...local, name: 'delete-test' }), 201)
  const response = await send('/api/sub/delete-test', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
  })
  assert.equal(response.ok, false)
  assert.equal((await api('sub/delete-test')).content, local.content)
  await api('sub/delete-test', { method: 'DELETE' })
})

test('同一 VM 内支持原地修改、异步、上下文、动态函数、Buffer、Lodash、快捷脚本和过滤', async () => {
  const process = [
    script(`async function operator(p, target, context) {
      await new Promise(resolve => setTimeout(resolve, 1))
      context.names = lodash.map(p, node => node.name).join('+')
      p[0].name = Buffer.from('中文').toString('utf8') + b64d(b64e('✓'))
    }`),
    script(`function operator(p, target, context) {
      p[0].name += context.names + eval('2+3') + new Function('return 6')()
    }`),
    script('$server.name += "!"'),
    {
      type: 'Script Filter',
      args: { content: 'function filter(p){return p.map(n => n.name !== "JP!")}' },
    },
  ]
  const result = await api('preview/sub', json({ ...local, process }))
  assert.equal(result.original.length, 2)
  assert.deepEqual(
    result.processed.map(p => p.name),
    ['中文✓HK+JP56!'],
  )
})

test('远程订阅包含完整原文，缓存命中，远程脚本可运行', async () => {
  const subscription = {
    name: 'test',
    source: 'remote',
    url: 'https://mock.test/sub',
    ua: 'test-client',
    process: [
      script('function operator(p,t,context){p[0].name=context.raw[0]}'),
      { type: 'Script Operator', args: { mode: 'link', content: 'https://mock.test/op.js' } },
    ],
  }
  for (let i = 0; i < 2; i++) {
    const result = await api('preview/sub', json(subscription))
    assert.equal(result.processed[0].name, remote + '-remote')
  }
  const fetched = requests.filter(r => r.url === subscription.url && r.method === 'GET')
  assert.equal(fetched.length, 1)
  assert.equal(fetched[0].headers.get('user-agent'), 'test-client')
})

test('GET 下载保留官方套餐、服务商页面和流量信息', async () => {
  await api('subs', json({ name: 'account', source: 'remote', url: 'https://mock.test/sub' }), 201)
  const response = await send('/download/account?target=ClashMeta')
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('profile-web-page-url'), 'https://billing.example.org/?ref=test')
  assert.equal(response.headers.get('plan-name'), 'test-plan')
  assert.equal(
    response.headers.get('subscription-userinfo'),
    'upload=123; download=456; total=1000000; expire=2000000000',
  )
})

test('HEAD 原样交给官方后端，不发起订阅下载或 Gist 备份与恢复', async t => {
  const instance = createWorker()
  t.after(() => instance.dispose())
  const request = (path, init) => instance.dispatchFetch(base + path, init)
  const sub = { name: 'probe', source: 'remote', url: 'https://mock.test/sub' }
  assert.equal((await request('/api/subs', json(sub))).status, 201)
  const settings = await request('/api/settings', json({ gistToken: 'test-only' }, 'PATCH'))
  assert.equal(settings.status, 200)

  const before = requests.length
  for (const path of [
    '/download/probe?target=ClashMeta',
    '/api/utils/backup?action=upload',
    '/api/utils/backup?action=download',
  ]) {
    const head = await request(path, { method: 'HEAD' })
    assert.equal(head.status, 200, path)
    assert.equal(await head.text(), '', path)
    assert.equal(requests.length, before, path)
  }
})

test('订阅内容、来源、脚本参数和输出格式交给官方处理', async () => {
  const process = [script('function operator(p){p[0].name = $options.label || "default"}')]
  await api('subs', json({ ...local, name: 'options', process }), 201)
  // 官方按字面量读取 $options，内容中的空格用 %20 编码。
  const content = encodeURIComponent(remote.replace('hk.example.org', 'override.example.org'))
  const options = encodeURIComponent(JSON.stringify({ label: 'custom-label' }))
  const result = await send(
    '/download/options?target=ClashMeta&content=' + content + '&$options=' + options,
  )
  const text = await result.text()
  assert.match(text, /override\.example\.org/)
  assert.match(text, /custom-label/)
  await api('subs', json({ name: 'source', source: 'remote', url: 'https://mock.test/sub' }), 201)
  const url = encodeURIComponent('http://mock.test/sub')
  const changed = await send('/download/source?target=ClashMeta&url=' + url + '&noFlow=true')
  assert.match(await changed.text(), /plain\.example\.org/)
  assert.equal((await api('sub/source')).url, 'https://mock.test/sub')
})

test('配置文件及官方分享路由直接使用同一前缀', async () => {
  await api('subs', json({ ...local, name: 'shared' }), 201)
  await api('collections', json({ name: 'mix', subscriptions: ['shared'] }), 201)
  await api('files', json({ name: 'example', source: 'local', content: 'profile-body' }), 201)
  for (const path of ['/api/file/example', '/share/file/example']) {
    assert.equal(await (await send(path)).text(), 'profile-body')
  }
  for (const path of ['/share/sub/shared/ClashMeta', '/share/col/mix/ClashMeta']) {
    assert.match(await (await send(path)).text(), /hk\.example\.org/)
  }
})

test('文件下载逐字节保留开头的 BOM，HEAD 仍无正文', async () => {
  for (const [name, content] of [
    ['plain', 'port: 8080\n'],
    ['bom', '\uFEFFport: 8080\n'],
    ['double-bom', '\uFEFF\uFEFF订阅🌏'],
    ['bom-only', '\uFEFF'],
  ]) {
    await api('files', json({ name, source: 'local', content }), 201)
    const response = await send('/api/file/' + name)
    assert.equal(response.status, 200)
    assert.match(response.headers.get('content-type'), /^text\/plain\b/i)
    // response.text() 会自动移除第一个 BOM。
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), Buffer.from(content))
  }
  const head = await send('/api/file/bom', { method: 'HEAD' })
  assert.equal(head.status, 200)
  assert.equal((await head.arrayBuffer()).byteLength, 0)
})

test('脚本联网遵循原生跳转和调用方的 auto-redirect 选项', async () => {
  const process = [
    script(`async function operator(p) {
      const get = (url, follow) => new Promise(resolve =>
        $httpClient.get({ url, "auto-redirect": follow }, (err, r, body) => resolve(err || r.status + body)))
      p[0].name = await get("https://mock.test/redirect", true)
      p[1].name = await get("https://mock.test/redirect", false)
      await get("https://mock.test/downgrade", true)
      await new Promise(resolve => $httpClient.post({ url: "https://mock.test/post", body: "test" }, resolve))
    }`),
  ]
  const before = requests.length
  const result = await api('preview/sub', json({ ...local, process }))
  assert.equal(result.processed[0].name, '200redirected')
  assert.equal(result.processed[1].name, '302')
  const sent = requests.slice(before)
  assert.ok(sent.some(r => r.url === 'http://mock.test/sub'))
  assert.ok(sent.some(r => r.method === 'POST' && r.url === 'https://other.test/writes'))
})

test('Mihomo 文件处理器同时使用 $content 与 main()', async () => {
  const file = {
    name: 'profile',
    type: 'mihomoConfig',
    sourceType: 'local',
    content: 'port: 7821',
    // 上游先检测 YAML 补丁，脚本顶层保持无缩进。
    process: [
      script(
        [
          '$content = "port: 9876"',
          'function main(config) {',
          '  config.mode = "direct"',
          '  return config',
          '}',
        ].join('\n'),
      ),
    ],
  }
  const result = await api('preview/file', json(file))
  assert.equal(result.processed.trim(), 'port: 9876\nmode: direct')
})

test('脚本抛错后，后续请求使用独立环境', async () => {
  const process = [script('throw new Error("oops")')]
  const response = await send('/api/preview/sub', json({ ...local, process }))
  assert.equal(response.status, 500)
  assert.equal((await response.json()).status, 'failed')
  assert.equal((await api('utils/env')).version, pins.backend.version)
})

test('定时触发使用官方同步接口，无配置时无需访问外部服务', async () => {
  const before = requests.length
  const backend = await worker.getWorker()
  const result = await backend.scheduled()
  assert.equal(result.outcome, 'ok')
  assert.equal(requests.length, before)
})

test('500 个节点的订阅可经脚本处理并生成 Clash Meta 配置', async () => {
  const content = Array.from(
    { length: 500 },
    (_, i) => `trojan://test@hk${i}.example.org:443#Test-${i}`,
  ).join('\n')
  const process = [script('function operator(p){p.forEach(node => node.name += "-done")}')]
  await api('subs', json({ name: 'many', source: 'local', content, process }), 201)
  const download = await send('/download/many?target=ClashMeta')
  const output = await download.text()
  assert.equal(download.status, 200)
  assert.equal(output.match(/Test-\d+-done/g)?.length, 500)
})

test('订阅及组合名称保留原始 URL 编码', async () => {
  const name = '香港 #1?套餐=A&B'
  const group = '组合?#1'
  await api('subs', json({ ...local, name }), 201)
  await api('collections', json({ name: group, subscriptions: [name] }), 201)
  for (const path of [
    '/download/' + encodeURIComponent(name),
    '/download/collection/' + encodeURIComponent(group),
  ]) {
    const url = path + '?target=ClashMeta&noFlow=true'
    const response = await send(url)
    assert.equal(response.status, 200)
    assert.match(await response.text(), /hk\.example\.org/)
  }
})

test('脚本跨请求读取文本保留开头的 BOM 和多字节字符', async () => {
  const value = '\uFEFF订阅🌏'
  const write = script(`function operator(p){
    $persistentStore.write(${JSON.stringify(value)}, "bom")
    $persistentStore.write("other", "\\uFEFFbom")
  }`)
  const read = script(`function operator(p){
    p[0].name = $persistentStore.read("bom")
    p[1].name = $persistentStore.read("\\uFEFFbom")
  }`)
  await api('preview/sub', json({ ...local, process: [write] }))
  const result = await api('preview/sub', json({ ...local, process: [read] }))
  assert.deepEqual(result.processed.map(node => node.name), [value, 'other'])
})

test('预览和下载均使用持久存储，官方请求对象不包含路径密钥', async () => {
  const write = value => script('function operator(p){$persistentStore.write("' + value + '","mark")}')
  const read = script('function operator(p){p[0].name=$persistentStore.read("mark");p[1].name=$request.url}')
  const preview = process => api('preview/sub', json({ ...local, process }))
  await preview([write('preview')])
  const first = await preview([read])
  assert.equal(first.processed[0].name, 'preview')
  assert.equal(first.processed[1].name, origin + '/api/preview/sub')
  await api('subs', json({ ...local, name: 'saved', process: [write('download')] }), 201)
  await send('/download/saved?target=ClashMeta')
  assert.equal((await preview([read])).processed[0].name, 'download')
})

test('本地恢复和旧版数据迁移全部由官方执行', async t => {
  const instance = createWorker()
  t.after(() => instance.dispose())
  const content = JSON.stringify({
    settings: {},
    subs: { legacy: { ...local, name: 'legacy', 'display-name': '旧版订阅' } },
    collections: { tags: { name: 'tags' } },
  })
  const restore = await instance.dispatchFetch(base + '/api/storage', json({ content }))
  assert.equal(restore.status, 200)
  const result = await instance.dispatchFetch(base + '/api/storage')
  const backup = await result.json()
  assert.equal(backup.schemaVersion, '2.0')
  assert.equal(backup.subs[0].displayName, '旧版订阅')
  assert.equal(backup.subs[0].content, remote)
  assert.equal(backup.collections[0].name, 'tags')
})

test('没有缓存的请求也能在返回响应后完成已发起的工作', { timeout: 10_000 }, async t => {
  const gate = Promise.withResolvers()
  const options = workerOptions()
  options.workers[0].dev.outboundService.handler = async () => {
    await gate.promise
    return new Response('done')
  }
  const instance = new Miniflare(options)
  t.after(() => instance.dispose())
  const preview = async code => {
    const request = json({ ...local, process: [script(code)] })
    const response = await instance.dispatchFetch(base + '/api/preview/sub', request)
    return (await response.json()).data.processed[0].name
  }
  try {
    const name = await preview(`function operator(p) {
      $httpClient.get("https://mock.test/delayed", (err, resp, body) => {
        $persistentStore.write(body, "delayed")
      })
      p[0].name = "ready"
    }`)
    assert.equal(name, 'ready')
  } finally {
    gate.resolve()
  }
  await t.waitFor(async () => {
    const name = await preview(
      'function operator(p){p[0].name=$persistentStore.read("delayed") || "waiting"}',
    )
    assert.equal(name, 'done')
  })
})
