import test from 'node:test'
import assert from 'node:assert/strict'
import { isUpgrade, pins, release } from '../scripts/releases.mjs'

test('拒绝错误的发布摘要，缓存文件也必须通过校验', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('changed'))
  const verified = await release('backend')
  assert.ok(verified.length > 0)
  assert.equal(fetch.mock.callCount(), 0)
  await assert.rejects(
    release('backend', { ...pins.backend, sha256: '0'.repeat(64) }),
    /SHA-256 校验失败/,
  )
  assert.equal(fetch.mock.callCount(), 1)
  assert.deepEqual(await release('backend'), verified)
})

test('只接受三段数字更高的版本，拒绝同版本摘要变更', () => {
  const current = { version: '2.10.9', sha256: 'a'.repeat(64) }
  const check = (version, sha256 = current.sha256) =>
    isUpgrade('backend', current, { version, sha256 })

  for (const version of ['2.10.10', '2.11.0', '3.0.0']) assert.equal(check(version), true, version)
  for (const version of ['2.10.9', '2.10.8', '2.9.99', '1.99.99']) {
    assert.equal(check(version), false, version)
  }
  assert.throws(() => check('2.10.9', 'b'.repeat(64)), /同版本摘要变更/)
  assert.throws(() => check('2.10.10-beta'), /版本号/)
})
