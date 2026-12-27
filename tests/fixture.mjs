import { Miniflare } from 'miniflare'
import { readFileSync } from 'node:fs'

const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8'))
export const origin = 'https://worker.test'
export const token = 'test-only-not-a-real-secret'
export const base = origin + '/' + token
export const remote = `proxies:
  - { name: HK, server: hk.example.org, port: 443, type: trojan, password: test }
  - { name: JP, server: jp.example.org, port: 443, type: trojan, password: test }
proxy-groups:
  - {name: Auto, type: select, proxies: [HK, JP]}
rules:
  - MATCH,Auto`
export const local = { name: 'demo', source: 'local', content: remote }
export const script = content => ({ type: 'Script Operator', args: { mode: 'content', content } })
export const requests = []

export function createWorker(secret) {
  return new Miniflare(workerOptions(secret))
}

export function workerOptions(secret = token) {
  const code = readFileSync('dist/index.js', 'utf8')
  const modules = { 'index.js': { type: 'esm', contents: code } }
  for (const [, file] of code.matchAll(/from "\.\/(.+?\.(?:bin|wasm|so))"/g)) {
    modules[file] = {
      type: file.endsWith('.bin') ? 'data' : 'wasm',
      contents: readFileSync('dist/' + file),
    }
  }
  return {
    cf: false,
    logRequests: false,
    workers: [
      {
        config: {
          name: config.name,
          compatibilityDate: config.compatibility_date,
          manifest: { mainModule: 'index.js', modules },
          assets: {
            directory: config.assets.directory,
            hasUserWorker: true,
          },
          env: {
            ASSETS: { type: 'assets' },
            BACKEND_TOKEN: { type: 'text', value: secret },
            STORE: { type: 'durable-object', worker: config.name, exportName: 'SubStore' },
          },
          exports: { SubStore: { type: 'durable-object', storage: 'sqlite' } },
        },
        dev: { outboundService: { type: 'fetcher', handler: mockRemote } },
      },
    ],
  }
}

function mockRemote(request) {
  requests.push(request)
  if (request.url === 'https://mock.test/redirect') {
    return new Response(null, { status: 302, headers: { location: 'https://other.test/target' } })
  }
  if (request.url === 'https://mock.test/post')
    return new Response(null, { status: 307, headers: { location: 'https://other.test/writes' } })
  if (request.url === 'https://mock.test/downgrade')
    return new Response(null, { status: 302, headers: { location: 'http://mock.test/sub' } })
  if (request.url === 'https://other.test/target') return new Response('redirected')
  if (request.url === 'https://mock.test/op.js') return new Response('$server.name += "-remote"')
  if (request.url === 'https://other.test/writes') return new Response('written')
  if (request.url === 'http://mock.test/sub')
    return new Response(remote.replace('hk.example.org', 'plain.example.org'))
  if (request.url === 'https://mock.test/sub') {
    return new Response(remote, {
      headers: {
        'Subscription-Userinfo': 'upload=123; download=456; total=1000000; expire=2000000000',
        'Profile-Web-Page-URL': 'https://billing.example.org/?ref=test',
        'Plan-Name': 'test-plan',
      },
    })
  }
  return new Response('Not found', { status: 404 })
}

export function json(data, method = 'POST') {
  return {
    method,
    body: JSON.stringify(data),
    headers: { 'Content-Type': 'application/json', Origin: origin },
  }
}
