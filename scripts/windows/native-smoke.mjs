import { _electron as electron } from '@playwright/test'
import { execFile } from 'node:child_process'
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms))
const profile = resolve('work', 'native-profile-' + Date.now())
const evidence = resolve('docs', 'windows')
await mkdir(profile, { recursive:true })
await mkdir(evidence, { recursive:true })
await writeFile(resolve(profile,'preferences.json'), JSON.stringify({ settings: { greeting:false, roaming:false, autonomous:false, sleep:false, tracking:false, mousePetting:false } }))
const desktop = await electron.launch({ args: [resolve('.'), '--settings'], env: { ...process.env, DESKTOP_CAT_TEST_PROFILE: profile } })
const results = { tests: [], hardware: null, fps: null }
const input = async (operation, first={}, last={}, path='') => {
  const values = ['-NoProfile','-File',resolve('scripts/windows/native-input.ps1'),'-Action',operation]
  if (first.x !== undefined) values.push('-X',String(first.x),'-Y',String(first.y))
  if (last.x !== undefined) values.push('-X2',String(last.x),'-Y2',String(last.y))
  if (path) values.push('-OutputPath',path)
  return (await run('powershell.exe',values,{ windowsHide:true })).stdout.trim()
}
const poll = async (test, label, timeout=8000) => {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    const answer = await test()
    if (answer) return answer
    await wait(125)
  }
  throw new Error(label)
}
const locate = name => poll(() => desktop.windows().find(page => new URL(page.url() || 'about:blank').searchParams.get('view') === name), 'Missing '+name)
const geometry = () => desktop.evaluate(({ BrowserWindow, screen }) => {
  const overlay = BrowserWindow.getAllWindows().find(win => !win.isFocusable())
  const area = overlay.getBounds()
  const display = screen.getDisplayMatching(area)
  return { area, display, visible:overlay.isVisible(), physical:screen.dipToScreenRect(overlay,area) }
})
const relative = (area, x, y) => desktop.evaluate(({ screen }, point) => screen.dipToScreenPoint(point), { x:area.x+x,y:area.y+y })
let failure
try {
  await desktop.evaluate(() => { Math.random = () => .82 })
  const settings = await locate('settings')
  const overlay = await locate('overlay')
  await overlay.locator('canvas[data-ready="true"]').waitFor()
  results.fps = await poll(() => overlay.locator('canvas').getAttribute('data-fps'), 'Missing frame sample')
  results.hardware = await desktop.evaluate(async ({ app, screen }) => ({ gpu:await app.getGPUInfo('basic'), displays:screen.getAllDisplays().map(d => ({ width:d.bounds.width,height:d.bounds.height,scale:d.scaleFactor })) }))
  const initial = await geometry()
  await desktop.evaluate(async ({ BrowserWindow }, geometry) => {
    const behind = new BrowserWindow({ x: Math.max(geometry.display.workArea.x, geometry.area.x-185), y:Math.max(geometry.display.workArea.y,geometry.area.y-142),
      width:geometry.area.width+185, height:geometry.area.height+142, title:'Desktop Cat Windows test surface', backgroundColor:'#e5e4da', alwaysOnTop:true,
      webPreferences:{ sandbox:true,contextIsolation:true } })
    behind.removeMenu()
    const html = '<!doctype html><body style="font: 18px Segoe UI; color:#3b4c39; background:#e5e4da;margin:30px"><h2>Desktop Cat</h2><p>Windows overlay test surface</p><div id="clicks">0</div><script>window.addEventListener("click",()=>{ const s=document.querySelector("#clicks");s.textContent=Number(s.textContent)+1; });</script>'
    await behind.loadURL('data:text/html,'+encodeURIComponent(html))
    behind.setTitle('Desktop Cat Windows test surface')
    behind.show()
    behind.moveTop()
    behind.focus()
    BrowserWindow.getAllWindows().find(win => !win.isFocusable()).moveTop()
    globalThis.desktopCatTestSurface = behind
  }, initial)
  await wait(750)
  const controlled = await poll(() => desktop.windows().find(page => page.url().startsWith('data:text/html')), 'Missing controlled test surface')
  const first = await geometry()
  const empty = await relative(first.area, 10, 17)
  const body = await relative(first.area, Math.floor(first.area.width*.51), Math.floor(first.area.height*.62))
  const outside = await relative(first.area,-35,-27)
  const clicks = () => controlled.locator('#clicks').textContent()
  results.diagnostic = { first, empty, body, foreground:await input('foreground'), outsideHit:await input('hit',outside), emptyHit:await input('hit',empty) }
  assert.match(results.diagnostic.outsideHit,/Desktop Cat Windows test surface$/,'The test surface is obscured. No native click sent.')
  await input('click',outside)
  results.diagnostic.cursor = await desktop.evaluate(({ screen }) => screen.getCursorScreenPoint())
  await poll(async () => await clicks() === '1','Native test click missed the controlled window outside the overlay')
  await desktop.evaluate(({ BrowserWindow }) => {
    globalThis.desktopCatTestSurface.setAlwaysOnTop(false)
    BrowserWindow.getAllWindows().find(win => !win.isFocusable()).moveTop()
  })
  await input('move',empty)
  assert.match(await input('hit',empty),/Desktop Cat Windows test surface$/,'Transparent pixels still intercept Win32 hit testing')
  await input('click',empty)
  await poll(async () => await clicks() === '2','Transparent pixels intercepted the click')
  results.tests.push('Transparent overlay passed a real Win32 click to the underlying test window')

  const count = async () => (await settings.evaluate(() => window.desktop.dashboard())).stats.interactions
  const initialCount = await count()
  await input('move',body)
  const mainPid = await desktop.evaluate(() => process.pid)
  results.diagnostic.bodyHit = await input('hit',body)
  results.diagnostic.bodyCursor = await desktop.evaluate(({ screen }) => screen.getCursorScreenPoint())
  results.diagnostic.bodyRay = await overlay.locator('canvas').getAttribute('data-hit')
  assert.match(results.diagnostic.bodyHit,new RegExp('^'+mainPid+' (?!.*test surface)'), 'Cat body is not the target of the native click')
  await input('click',body)
  await poll(async () => await count() === initialCount+1,'Win32 cat click did not pet the model')
  assert.equal(await clicks(),'2')
  const active = await desktop.evaluate(() => globalThis.desktopCatTestSurface.isFocused())
  assert.equal(active,true)
  results.tests.push('Real Win32 cat click increased affection without giving the overlay focus')

  const destination = { x:body.x - Math.round(88 * first.display.scaleFactor),y:body.y - Math.round(38 * first.display.scaleFactor) }
  await input('drag',body,destination)
  const dragged = await poll(async () => {
    const next = await geometry()
    return next.area.x < first.area.x - 60 && next.area.y < first.area.y - 24 ? next : null
  }, 'Win32 drag did not move the overlay')
  assert.equal(await clicks(),'2')
  results.tests.push('Real Win32 drag moved the overlay without leaking the click')

  const region = dragged.physical
  await input('screenshot',{x:region.x,y:region.y},{x:region.width,y:region.height},resolve(evidence,'desktop-overlay.png'))
  await desktop.evaluate(() => { globalThis.desktopCatTestSurface.setFullScreen(true); globalThis.desktopCatTestSurface.focus() })
  await poll(async () => !(await geometry()).visible,'Overlay did not hide in fullscreen')
  await desktop.evaluate(() => globalThis.desktopCatTestSurface.setFullScreen(false))
  await poll(async () => (await geometry()).visible,'Overlay did not restore after fullscreen')
  results.tests.push('Foreground fullscreen hid and restored the real overlay')

  await desktop.evaluate(() => { Math.random = () => .4 })
  await settings.evaluate(async () => {
    await window.desktop.setting('sleep',false)
    await window.desktop.setting('autonomous',true)
    await window.desktop.setting('frequency',3)
    await window.desktop.setting('roaming',true)
  })
  const before = await geometry()
  await poll(async () => Math.abs((await geometry()).area.x-before.area.x) > 25,'Autonomous roaming did not move the Win32 window',15000)
  results.tests.push('Autonomous walking moved the Win32 overlay without user input')
  await settings.evaluate(() => window.desktop.action('pin'))
  const pinned = await geometry()
  await wait(2400)
  assert.equal((await geometry()).area.x,pinned.area.x)
  results.tests.push('Stay here stopped autonomous movement')

  await desktop.evaluate(({ powerMonitor }) => powerMonitor.emit('suspend'))
  await poll(async () => !(await geometry()).visible,'Suspend signal did not hide overlay')
  await desktop.evaluate(({ powerMonitor }) => powerMonitor.emit('resume'))
  await poll(async () => (await geometry()).visible,'Resume signal did not restore overlay')
  results.tests.push('Injected Electron suspend and resume events preserved the running overlay')
  const displays = await settings.evaluate(async () => (await window.desktop.dashboard()).displays)
  for (const display of displays) {
    await settings.evaluate(id => window.desktop.setting('monitor',id), display.id)
    const moved = await geometry()
    assert.equal(String(moved.display.id),display.id)
    if (moved.display.scaleFactor !== 1) assert.ok(moved.physical.width > moved.area.width)
  }
  results.tests.push('Moved to '+displays.length+' real monitor work areas and checked DPI conversion')
} catch (error) {
  failure = error
  results.failure = String(error)
} finally {
  const child = desktop.process()
  const exited = new Promise(resolve => child.once('exit',resolve))
  await desktop.evaluate(({ app }) => { setTimeout(() => app.quit(),100) }).catch(() => {})
  await Promise.race([exited,wait(5000)])
  if (child.exitCode === null) child.kill()
  await writeFile(resolve(evidence,'native-smoke.json'),JSON.stringify(results,null,2))
  console.log(JSON.stringify({ tests:results.tests, failure:results.failure, fps:results.fps }))
}
if (failure) throw failure
