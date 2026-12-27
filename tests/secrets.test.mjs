import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseEnv } from 'node:util'

test('开发和生产密钥独立生成，重试不覆盖文件或打印密钥', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'sub-store-test-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const run = target =>
    spawnSync(process.execPath, [resolve('scripts/init-secret.mjs'), target], { cwd, encoding: 'utf8' })
  const keys = new Set()
  for (const [target, path] of [
    ['local', '.dev.vars'],
    ['production', '.secrets/production.json'],
  ]) {
    const file = join(cwd, path)
    const first = run(target)
    assert.equal(first.status, 0)
    const contents = readFileSync(file, 'utf8')
    const values = target === 'local' ? parseEnv(contents) : JSON.parse(contents)
    if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o777, 0o600)
    const retry = run(target)
    assert.equal(retry.status, 0)
    assert.ok(readFileSync(file, 'utf8') === contents)
    assert.deepEqual(Object.keys(values), ['BACKEND_TOKEN'])
    const token = values.BACKEND_TOKEN
    assert.ok(/^[a-f0-9]{48}$/.test(token))
    keys.add(token)
    for (const result of [first, retry]) assert.ok(!(result.stdout + result.stderr).includes(token))

    const oldFile =
      target === 'local'
        ? 'ADMIN_TOKEN=previous-admin-token-for-tests\nDOWNLOAD_TOKEN=previous-download-token-for-tests'
        : JSON.stringify({ ADMIN_TOKEN: token, DOWNLOAD_TOKEN: 'previous-download-token-for-tests' })
    writeFileSync(file, oldFile)
    const rejected = run(target)
    assert.notEqual(rejected.status, 0)
    assert.match(rejected.stderr, /BACKEND_TOKEN/)
    assert.ok(readFileSync(file, 'utf8') === oldFile)
  }
  assert.equal(keys.size, 2)
  const invalid = '{"BACKEND_TOKEN":"only-a-fake-key-for-format-errors",}'
  const production = join(cwd, '.secrets/production.json')
  writeFileSync(production, invalid)
  const bad = run('production')
  assert.notEqual(bad.status, 0)
  assert.match(bad.stderr, /格式有误/)
  assert.ok(!(bad.stdout + bad.stderr).includes('only-a-fake-key-for-format-errors'))
  assert.equal(readFileSync(production, 'utf8'), invalid)

  const local = join(cwd, '.dev.vars')
  writeFileSync(local, 'BACKEND_TOKEN=invalid/segment')
  assert.notEqual(run('local').status, 0)
  writeFileSync(local, 'BACKEND_TOKEN=Manual_Token-For_Local_Test')
  assert.equal(run('local').status, 0)
})
