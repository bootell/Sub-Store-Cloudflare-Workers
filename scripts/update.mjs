import { writeFile } from 'node:fs/promises'
import { isUpgrade, latest, pins, release } from './releases.mjs'

const updated = { ...pins }
for (const name of Object.keys(pins)) {
  const next = await latest(name)
  const current = pins[name]
  if (!isUpgrade(name, current, next)) continue
  await release(name, next)
  updated[name] = next
  console.log(`${name} ${current.version} → ${next.version}`)
}
if (JSON.stringify(updated) !== JSON.stringify(pins)) {
  await writeFile('upstream.json', JSON.stringify(updated, null, 2) + '\n')
} else {
  console.log('官方前后端均无更新')
}
