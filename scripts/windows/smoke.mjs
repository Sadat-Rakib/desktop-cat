import { _electron as electron } from '@playwright/test'
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { performance } from 'node:perf_hooks'

const root = resolve('.')
const profile = resolve('work', 'smoke-profile-' + Date.now())
const evidence = resolve('docs', 'windows')
await mkdir(profile, { recursive: true })
await mkdir(evidence, { recursive: true })
await writeFile(resolve(profile, 'preferences.json'), JSON.stringify({ settings: { greeting: false, roaming: false } }))
const env = { ...process.env, DESKTOP_CAT_TEST_PROFILE: profile }
const executable = process.argv[2] && resolve(process.argv[2])
const launch = () => electron.launch({ ...(executable ? { executablePath: executable } : {}), args: executable ? ['--settings'] : [root, '--settings'], env, timeout: 25000 })
const begin = performance.now()
let app = await launch()
const results = { launches: [], settings: [], errors: [], metrics: [] }
const closed = new WeakSet()
async function close(current) {
  if (closed.has(current)) return
  const process = current.process()
  if (process.exitCode !== null) { closed.add(current); return }
  const exited = new Promise(resolve => process.once('exit', resolve))
  await current.evaluate(({ app }) => { setTimeout(() => app.quit(), 100) }).catch(() => {})
  await Promise.race([exited, new Promise((_, reject) => {
    setTimeout(() => { process.kill(); reject(new Error('Electron did not exit cleanly')) }, 6000).unref()
  })])
  closed.add(current)
}
try {
  app.on('window', page => page.on('pageerror', error => results.errors.push(String(error))))
  const windows = () => app.windows()
  const named = async name => {
    for (let count = 0; count < 100; count++) {
      const page = windows().find(p => new URL(p.url() || 'about:blank').searchParams.get('view') === name)
      if (page) return page
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    throw new Error('Missing ' + name + ' window')
  }
  const settings = await named('settings')
  const overlay = await named('overlay')
  overlay.on('console', msg => { if (msg.type() === 'error') results.errors.push(msg.text()) })
  await settings.getByRole('heading', { name: 'General' }).waitFor()
  await overlay.locator('canvas[data-ready="true"]').waitFor()
  for (let count = 0; count < 80; count++) {
    const visible = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some(w => !w.isFocusable() && w.isVisible()))
    if (visible) break
    if (count === 79) throw new Error('3D overlay did not become visible')
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  assert.equal(await overlay.getByRole('alert').count(), 0)
  results.launches.push(Math.round(performance.now()-begin))
  await settings.screenshot({ path: resolve(evidence,'settings.png') })
  await overlay.screenshot({ path: resolve(evidence,'overlay.png'), omitBackground: true })
  await settings.getByLabel('Cat name').fill('Cleo')
  await settings.getByLabel('Cat name').press('Tab')
  await settings.getByText('Cleo today').waitFor()
  await settings.getByRole('button', { name: 'Feed', exact: true }).click()
  const fed = await settings.evaluate(() => window.desktop.dashboard())
  assert.equal(fed.pet.hunger, 0)
  await settings.getByRole('button', { name: 'Pet', exact: true }).click()
  await settings.getByRole('button', { name: 'Play', exact: true }).click()
  const played = await settings.evaluate(() => window.desktop.dashboard())
  assert.equal(played.stats.interactions, 3)
  assert.ok(played.pet.affection > 30)
  results.settings.push('Rename, feed, pet, play, stats')
  await settings.getByRole('button', { name: 'Assistant', exact: true }).click()
  await settings.getByRole('button', { name: 'Start focus' }).click()
  await settings.getByRole('button', { name: 'Stop timer' }).waitFor()
  assert.equal((await settings.evaluate(() => window.desktop.dashboard())).session.type, 'focus')
  await settings.getByRole('button', { name: 'Stop timer' }).click()
  await settings.getByLabel('Reminder message').fill('Desk test')
  const local = new Date(Date.now() + 3600000)
  const clock = local.getFullYear() + '-' + [local.getMonth()+1, local.getDate()].map(n => String(n).padStart(2,'0')).join('-') + 'T' + [local.getHours(),local.getMinutes()].map(n => String(n).padStart(2,'0')).join(':')
  await settings.getByLabel('Reminder date and time').fill(clock)
  await settings.getByRole('button', { name: 'Add', exact: true }).click()
  await settings.getByText('Desk test').waitFor()
  await settings.getByRole('button', { name: 'Remove Desk test' }).click()
  await settings.getByText('No personal reminders.').waitFor()
  await settings.evaluate(() => window.desktop.task('Take a test break', Date.now()+1200))
  await overlay.getByText('Take a test break').waitFor()
  await overlay.screenshot({ path: resolve(evidence,'reminder.png'), omitBackground:true })
  await overlay.getByRole('button', { name:'Snooze' }).click()
  await overlay.getByText('Take a test break').waitFor({ state:'hidden' })
  assert.equal((await settings.evaluate(() => window.desktop.dashboard())).snoozes[0].text, 'Take a test break')
  await settings.getByRole('button', { name:'Remove Take a test break' }).click()
  await settings.getByRole('switch', { name: 'Quiet hours' }).check()
  await settings.getByLabel('Quiet hours start').waitFor()
  await settings.screenshot({ path: resolve(evidence,'assistant.png') })
  results.settings.push('Pomodoro, task creation/removal, reminder bubble and snooze, quiet hours')
  await settings.getByRole('button', { name: 'General', exact: true }).click()
  await settings.getByRole('switch', { name: 'Show cat' }).uncheck()
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some(w => !w.isFocusable() && w.isVisible())), false)
  await settings.getByRole('switch', { name: 'Show cat' }).check()
  if (executable && process.env.DESKTOP_CAT_INSTALL_CHECK === '1') {
    await settings.getByRole('switch', { name: 'Launch at sign-in' }).check()
    results.settings.push('Enabled packaged startup registration')
  }
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(w => w.isFocusable()).close())
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some(w => !w.isFocusable() && w.isVisible())), true)
  if (!executable) {
    await new Promise(resolve => setTimeout(resolve, 2200))
    await app.evaluate(({ app }) => app.getAppMetrics())
    for (let i = 0; i < 5; i++) {
      await new Promise(resolve => setTimeout(resolve, 1000))
      results.metrics.push(await app.evaluate(({ app }) => app.getAppMetrics().map(p => ({ type:p.type, pid:p.pid, cpu:p.cpu.percentCPUUsage, workingSetKiB:p.memory.workingSetSize }))))
    }
  }
  await close(app)
  if (!executable) {
    const saved = JSON.parse(await readFile(resolve(profile,'preferences.json'), 'utf8'))
    assert.equal(saved.settings.name, 'Cleo')
    assert.equal(saved.pet.hunger, 0)
    app = await launch()
    const reopened = await named('settings')
    await reopened.getByText('Cleo today').waitFor()
    results.settings.push('Persisted after full Electron restart')
  }
  assert.equal(results.errors.length, 0, results.errors.join('\n'))
} finally {
  let quitError
  await close(app).catch(error => { quitError = error; results.errors.push(String(error)) })
  await writeFile(resolve(evidence, executable ? 'packaged-smoke.json' : 'smoke.json'), JSON.stringify(results, null, 2))
  console.log(JSON.stringify({ ...results, metrics: results.metrics.length }))
  if (quitError) throw quitError
}
