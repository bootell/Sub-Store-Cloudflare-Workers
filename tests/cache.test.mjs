import test from 'node:test'
import assert from 'node:assert/strict'
import { Miniflare } from 'miniflare'
import { base, workerOptions, json, local, remote, script } from './fixture.mjs'

const subscription = { name: 'test', source: 'remote', url: 'https://mock.test/source' }
const optimistic = { ...subscription, url: subscription.url + '#cacheKey=primary' }

function nodes(version) {
  return new Response(remote.replace('hk.example.org', 'node' + version + '.example.org'))
}

function setup(t, remoteHandler) {
  const options = workerOptions()
  options.workers[0].dev.outboundService.handler = remoteHandler
  const worker = new Miniflare(options)
  t.after(() => worker.dispose())
  const api = (path, init) => worker.dispatchFetch(base + '/api/' + path, init)
  async function download(query = '') {
    const path = '/download/test?target=ClashMeta&noFlow=true' + query
    const response = await worker.dispatchFetch(base + path)
    assert.equal(response.status, 200)
    return response.text()
  }
  return { api, download }
}

test('普通下载复用缓存，noCache=true 重新拉取并更新缓存', async t => {
  let calls = 0
  const { api, download } = setup(t, () => nodes(++calls))
  assert.equal((await api('subs', json(subscription))).status, 201)
  assert.match(await download(), /node1\.example\.org/)
  assert.match(await download(), /node1\.example\.org/)
  assert.equal(calls, 1)
  assert.match(await download('&noCache=true'), /node2\.example\.org/)
  assert.match(await download(), /node2\.example\.org/)
  assert.equal(calls, 2)
})

async function cachedBody(api) {
  // 直接查看官方缓存，避免轮询下载本身又发起刷新。
  const read = script(
    'function operator(p){p[0].name=$persistentStore.read("sub-store-cached-custom-primary")||"empty"}',
  )
  const response = await api('preview/sub', json({ ...local, process: [read] }))
  return (await response.json()).data.processed[0].name
}

test('命中 cacheKey 先返回旧值，后台刷新后复用新值', async t => {
  let calls = 0
  const gate = Promise.withResolvers()
  const { api, download } = setup(t, async () => {
    const version = ++calls
    if (version === 2) await gate.promise
    return nodes(version)
  })
  assert.equal((await api('subs', json(optimistic))).status, 201)
  assert.match(await download(), /node1\.example\.org/)
  assert.equal((await api('utils/refresh')).status, 200)
  try {
    // 收到旧内容后才允许上游返回新内容。
    assert.match(await download(), /node1\.example\.org/)
    await t.waitFor(() => assert.equal(calls, 2))
  } finally {
    gate.resolve()
  }
  await t.waitFor(async () => assert.match(await cachedBody(api), /node2\.example\.org/))
  assert.match(await download(), /node2\.example\.org/)
  assert.equal(calls, 2)
})

test('计时器触发的后台刷新失败时保留旧值，下次下载可重试', async t => {
  let calls = 0
  const { api, download } = setup(t, () => {
    if (++calls === 2) return new Response('unavailable', { status: 503 })
    return nodes(calls)
  })
  assert.equal((await api('subs', json(optimistic))).status, 201)
  // 官方限速选项会先启动计时器，再发起刷新请求。
  const settings = await api('settings', json({ backendRequestConcurrencyWaitTime: 20 }, 'PATCH'))
  assert.equal(settings.status, 200)
  assert.equal((await api('preview/sub', json(optimistic))).status, 200)
  assert.match(await cachedBody(api), /node1\.example\.org/)
  assert.equal((await api('utils/refresh')).status, 200)
  assert.match(await download(), /node1\.example\.org/)
  await t.waitFor(() => assert.equal(calls, 2))
  assert.match(await cachedBody(api), /node1\.example\.org/)
  assert.match(await download(), /node1\.example\.org/)
  await t.waitFor(async () => assert.match(await cachedBody(api), /node3\.example\.org/))
  assert.equal(calls, 3)
})
