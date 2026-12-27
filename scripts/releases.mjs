import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import * as http from 'node:http'

http.setGlobalProxyFromEnv?.()

export const sources = {
  backend: { repo: 'Sub-Store', file: 'sub-store.min.js' },
  frontend: { repo: 'Sub-Store-Front-End', file: 'dist.zip' },
}

export const pins = JSON.parse(await readFile('upstream.json', 'utf8'))
const digest = bytes => createHash('sha256').update(bytes).digest('hex')

async function get(url, headers) {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(90_000) })
  if (!response.ok) throw new Error(`下载 ${url} 失败 (HTTP ${response.status})`)
  return response
}

function validatePin(name, { version, sha256 }) {
  if (!/^\d+\.\d+\.\d+$/.test(version) || !/^[0-9a-f]{64}$/.test(sha256)) {
    throw new Error(`${sources[name].repo} 版本号或 SHA-256 无效`)
  }
}

// GitHub 的 latest 标签可能指向更早的发布版本。
export function isUpgrade(name, current, next) {
  validatePin(name, current)
  validatePin(name, next)
  const from = current.version.split('.').map(BigInt)
  const to = next.version.split('.').map(BigInt)
  for (let i = 0; i < from.length; i++) {
    if (to[i] !== from[i]) return to[i] > from[i]
  }
  if (current.sha256 !== next.sha256) throw new Error(`${name} 同版本摘要变更，请人工核实`)
  return false
}

export async function release(name, pin = pins[name]) {
  validatePin(name, pin)
  const { repo, file } = sources[name]
  const { version, sha256 } = pin
  const path = `.cache/${file}`
  const cached = await readFile(path).catch(error => {
    if (error.code !== 'ENOENT') throw error
  })
  if (cached && digest(cached) === sha256) return cached

  const response = await get(
    `https://github.com/sub-store-org/${repo}/releases/download/${version}/${file}`,
  )
  const bytes = Buffer.from(await response.arrayBuffer())
  if (digest(bytes) !== sha256) throw new Error(`${file} SHA-256 校验失败`)
  await mkdir('.cache', { recursive: true })
  await writeFile(path, bytes)
  return bytes
}

export async function latest(name) {
  const { repo, file } = sources[name]
  const headers = { Accept: 'application/vnd.github+json' }
  if (process.env.GITHUB_TOKEN) headers.Authorization = 'Bearer ' + process.env.GITHUB_TOKEN
  const response = await get(
    `https://api.github.com/repos/sub-store-org/${repo}/releases/latest`,
    headers,
  )
  const { tag_name: version, assets } = await response.json()
  const asset = assets.find(item => item.name === file)
  if (!asset?.digest?.startsWith('sha256:')) throw new Error(`${repo} 缺少 ${file} 的发布摘要`)
  return { version, sha256: asset.digest.slice(7) }
}
