// Launch the built app, trigger Feed / Water / Play, and screenshot the overlay mid-activity.
// usage: npm run build && node scripts/windows/activity-shots.mjs
import { _electron as electron } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const profile = resolve('work', 'shots-profile-' + Date.now())
const out = resolve('work', 'activity-shots')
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
  for (const [button, stops] of [['Feed', [1200, 3000, 5200]], ['Give water', [1500, 3500]], ['Play', [1200, 2500, 3900]]]) {
    await settings.getByRole('button', { name: button, exact: true }).click()
    let last = 0
    for (const at of stops) {
      await wait(at - last)
      last = at
      await overlay.screenshot({ path: resolve(out, `${button.split(' ').pop().toLowerCase()}-${at}.png`), omitBackground: true })
    }
    await wait(7000 - last)
  }
  console.log(JSON.stringify({ errors }))
} finally {
  await app.evaluate(({ app }) => setTimeout(() => app.quit(), 100)).catch(() => {})
  await wait(1500)
  try { app.process().kill() } catch {}
}
