// Launch the built app, sit the cat down and pet it (Sit -> PetSit -> Sit), then put it to sleep and pet it
// (Sleep -> PetLie -> Sleep), checking it is stroked where it is instead of standing up.
// usage: npm run build && node scripts/windows/pet-shots.mjs [path-to-exe]
import { _electron as electron } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const profile = resolve('work', 'shots-profile-' + Date.now())
const out = resolve('work', 'pet-shots')
await mkdir(profile, { recursive: true })
await mkdir(out, { recursive: true })
await writeFile(resolve(profile, 'preferences.json'), JSON.stringify({ settings: { greeting: false, roaming: false, autonomous: false } }))
const exe = process.argv[2] && resolve(process.argv[2])
const app = await electron.launch({ ...(exe ? { executablePath: exe } : {}), args: exe ? ['--settings'] : [resolve('.'), '--settings'], env: { ...process.env, DESKTOP_CAT_TEST_PROFILE: profile }, timeout: 25000 })
const errors = []
const named = async name => {
  for (let i = 0; i < 100; i++) {
    const page = app.windows().find(p => new URL(p.url() || 'about:blank').searchParams.get('view') === name)
    if (page) return page
    await new Promise(r => setTimeout(r, 100))
  }
  throw new Error('Missing ' + name)
}
const wait = ms => new Promise(r => setTimeout(r, ms))
try {
  const settings = await named('settings')
  const overlay = await named('overlay')
  overlay.on('pageerror', e => errors.push(String(e)))
  overlay.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await overlay.locator('canvas[data-ready="true"]').waitFor()
  await wait(1500)
  await overlay.screenshot({ path: resolve(out, 'idle.png'), omitBackground: true })
  const shoot = name => overlay.screenshot({ path: resolve(out, name + '.png'), omitBackground: true })
  const pose = () => overlay.locator('canvas').first().getAttribute('data-pose')
  const log = []
  await settings.getByRole('button', { name: 'Sit', exact: true }).click()
  await wait(2500)
  log.push(['sitting', await pose()]); await shoot('s-sitting')
  await settings.getByRole('button', { name: 'Pet', exact: true }).click()
  for (const at of [700, 1500, 2300]) { await wait(800); log.push(['petsit+' + at, await pose()]); await shoot('s-petsit-' + at) }
  await wait(1200)
  log.push(['after', await pose()]); await shoot('s-after')
  await settings.getByRole('button', { name: 'Sleep', exact: true }).click()
  await wait(4500)
  log.push(['asleep', await pose()]); await shoot('a-asleep')
  await settings.getByRole('button', { name: 'Pet', exact: true }).click()
  for (const at of [700, 1500, 2300]) { await wait(800); log.push(['pet+' + at, await pose()]); await shoot('b-petlie-' + at) }
  await wait(2500)
  log.push(['after', await pose()]); await shoot('c-after')
  console.log(JSON.stringify(log))
  console.log(JSON.stringify({ errors }))
} finally {
  await app.evaluate(({ app }) => setTimeout(() => app.quit(), 100)).catch(() => {})
  await wait(1500)
  try { app.process().kill() } catch {}
}
