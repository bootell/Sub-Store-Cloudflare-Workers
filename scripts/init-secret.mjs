import { randomBytes } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { parseEnv } from 'node:util'

const target = process.argv[2]
if (!['local', 'production'].includes(target)) throw new Error('请指定 local 或 production')
const local = target === 'local'
const path = local ? '.dev.vars' : '.secrets/production.json'
if (!local) await mkdir('.secrets', { recursive: true, mode: 0o700 })

const token = randomBytes(24).toString('hex')
const content = local ? 'BACKEND_TOKEN=' + token : JSON.stringify({ BACKEND_TOKEN: token }, null, 2)
try {
  await writeFile(path, content + '\n', { mode: 0o600, flag: 'wx' })
} catch (error) {
  if (error.code !== 'EEXIST') throw error
  const existing = await readFile(path, 'utf8')
  let values
  try {
    values = local ? parseEnv(existing) : JSON.parse(existing)
  } catch {
    // 原始解析异常可能附带包含密钥的一整行。
    throw new Error(`${path} 格式有误，请检查文件格式后重试`)
  }
  if (
    typeof values?.BACKEND_TOKEN !== 'string' ||
    Object.keys(values).length !== 1 ||
    !/^[A-Za-z0-9_-]+$/.test(values.BACKEND_TOKEN)
  ) {
    throw new Error(
      `${path} 应只包含 BACKEND_TOKEN，使用字母、数字、下划线或短横线。旧版密钥文件请移出项目后重试，生成新密钥。`,
    )
  }
}
console.log(`请从 ${path} 读取 BACKEND_TOKEN，首次访问站点根地址加 /api/connect#<BACKEND_TOKEN>。`)
