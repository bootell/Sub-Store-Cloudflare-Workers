import test from 'node:test'
import assert from 'node:assert/strict'
import { Miniflare } from 'miniflare'
import { base, json, local, script, workerOptions } from './fixture.mjs'

test('脚本上传保留文本、对象、二进制视图及显式内容类型', async t => {
  const received = new Map()
  const options = workerOptions()
  options.workers[0].dev.outboundService.handler = async request => {
    received.set(new URL(request.url).pathname, {
      type: request.headers.get('content-type'),
      bytes: Buffer.from(await request.arrayBuffer()),
    })
    return new Response('ok')
  }
  const worker = new Miniflare(options)
  t.after(() => worker.dispose())

  const upload = script(`async function operator(p) {
    function post(name, body, headers) {
      return new Promise((resolve, reject) => {
        const url = new URL(name, 'https://mock.test/')
        $httpClient.post({url, body, headers}, (err, res) => {
          if (err) reject(new Error(err))
          else resolve(res.status)
        })
      })
    }
    await post('text', '{"already":"serialized"}')
    await post('json', {name: '香港', nodes: [1, 2], created: new Date(0)})
    await post('custom', {ok: true}, {'Content-Type': 'application/vnd.test+json'})
    const data = new Uint8Array([42, 0, 128, 255, 43])
    await post('view', data.subarray(1, 4), {'content-type': 'application/octet-stream'})
    await post('buffer', data.buffer)
    await post('empty', new Uint8Array(0))
  }`)
  const res = await worker.dispatchFetch(base + '/api/preview/sub', json({ ...local, process: [upload] }))
  assert.equal(res.status, 200)
  assert.equal(received.get('/text').bytes.toString(), '{"already":"serialized"}')
  assert.equal(received.get('/json').type, 'application/json')
  assert.deepEqual(JSON.parse(received.get('/json').bytes.toString()), {
    name: '香港',
    nodes: [1, 2],
    created: '1970-01-01T00:00:00.000Z',
  })
  assert.equal(received.get('/custom').type, 'application/vnd.test+json')
  assert.equal(received.get('/custom').bytes.toString(), '{"ok":true}')
  assert.deepEqual(received.get('/view'), {
    type: 'application/octet-stream',
    bytes: Buffer.from([0, 128, 255]),
  })
  assert.deepEqual(received.get('/buffer').bytes, Buffer.from([42, 0, 128, 255, 43]))
  assert.equal(received.get('/empty').bytes.length, 0)
})
