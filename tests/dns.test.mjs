import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { Miniflare } from 'miniflare'
import { base, json, local, script, workerOptions } from './fixture.mjs'

const options = workerOptions()
const endpoints = []
const largeSize = 4 * 1024 * 1024 + 1
options.workers[0].dev.outboundService.handler = request => {
  const url = new URL(request.url)
  if (url.pathname === '/bytes') return new Response(Uint8Array.of(0, 128, 192, 255))
  if (url.pathname === '/large') return new Response(new Uint8Array(largeSize))

  endpoints.push(url.origin + url.pathname)
  assert.equal(request.headers.get('accept'), 'application/dns-message')
  const query = Buffer.from(url.searchParams.get('dns'), 'base64url')
  // 复制问题段，返回使用名称压缩指针的 A 或 AAAA 记录，不复制请求中的 EDNS。
  const end = query.indexOf(0, 12) + 5
  const ipv6 = query.readUInt16BE(end - 4) === 28
  const reply = Buffer.concat([
    query.subarray(0, 2),
    Buffer.from('81800001000100000000', 'hex'),
    query.subarray(12, end),
    Buffer.from(ipv6 ? 'c00c001c00010000003c0010' : 'c00c000100010000003c0004', 'hex'),
    Buffer.from(ipv6 ? '20010db8000000000000000000000025' : 'c0000219', 'hex'),
  ])
  return new Response(reply, { headers: { 'Content-Type': 'application/dns-message' } })
}
const worker = new Miniflare(options)
after(() => worker.dispose())

async function preview(process) {
  const init = json({ ...local, process: [process] })
  const res = await worker.dispatchFetch(base + '/api/preview/sub', init)
  assert.equal(res.status, 200)
  return (await res.json()).data.processed
}

test('官方域名解析保留 DoH 原始字节，使用对应服务商的域名并保留自定义地址', async () => {
  for (const [provider, type, endpoint] of [
    ['Google', 'IPv4', 'https://dns.google/dns-query'],
    ['Cloudflare', 'IPv6', 'https://cloudflare-dns.com/dns-query'],
    ['Custom', 'IPv4', 'https://mock.test/custom-dns'],
  ]) {
    endpoints.length = 0
    const nodes = await preview({
      type: 'Resolve Domain Operator',
      args: {
        provider,
        type,
        url: 'https://mock.test/custom-dns',
        cache: 'disabled',
        filter: 'removeFailed',
      },
    })
    const ip = type === 'IPv6' ? '2001:db8::25' : '192.0.2.25'
    assert.deepEqual(
      nodes.map(n => n.server),
      [ip, ip],
      provider,
    )
    assert.deepEqual(endpoints, [endpoint, endpoint], provider)
  }
})

test('二进制回调保留空字节和非 UTF-8 字节，超过 4 MiB 的响应仍能完整读取', async () => {
  const nodes = await preview(
    script(`async function operator(p) {
    const read = path => new Promise((resolve, reject) => {
      $httpClient.get({ url: 'https://mock.test/' + path, 'binary-mode': true }, (err, res, body) => {
        if (err) reject(new Error(err))
        else resolve(body)
      })
    })
    const bytes = await read('bytes')
    p[0].name = [bytes instanceof Uint8Array, ...bytes].join(',')
    p[1].name = String((await read('large')).byteLength)
  }`),
  )
  assert.deepEqual(
    nodes.map(n => n.name),
    ['true,0,128,192,255', String(largeSize)],
  )
})
