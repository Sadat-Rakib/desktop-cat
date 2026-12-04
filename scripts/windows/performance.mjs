import { _electron as electron } from '@playwright/test'
import { execFile } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { availableParallelism, cpus } from 'node:os'
import { resolve } from 'node:path'
import { promisify } from 'node:util'
import { performance } from 'node:perf_hooks'

const run = promisify(execFile)
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
const root = resolve('.')
const profile = resolve('work', 'performance-profile-' + Date.now())
const out = resolve('docs/windows/performance.json')
await mkdir(profile, {recursive:true})
await writeFile(resolve(profile,'preferences.json'), JSON.stringify({ settings: { greeting:false, roaming:false, autonomous:false, fullscreen:false, tracking:false, mousePetting:false, batterySaver:false } }))
const started = performance.now()
const desktop = await electron.launch({ args:[root], env:{...process.env,DESKTOP_CAT_TEST_PROFILE:profile} })
const results = { host:{ processor:cpus()[0].model, logicalProcessors:availableParallelism() }, scenarios:{} }
const poll = async (call, timeout=15000) => {
  const end = Date.now()+timeout
  while (Date.now()<end) {
    const result = await call()
    if (result) return result
    await wait(120)
  }
  throw new Error('Condition timed out')
}
const metrics = () => desktop.evaluate(({ app }) => app.getAppMetrics().map(entry => ({
  pid:entry.pid, type:entry.type, percent:entry.cpu.percentCPUUsage,
  seconds:entry.cpu.cumulativeCPUUsage, workingKiB:entry.memory.workingSetSize,
})))
async function counters(pids) {
  const command = `
    $ids = @(${pids.join(',')})
    $engine = @(Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine -ErrorAction SilentlyContinue |
      Where-Object { $_.Name -match '^pid_([0-9]+)_' -and $ids -contains [int]$Matches[1] } |
      Select-Object Name,UtilizationPercentage)
    $processes = @(Get-CimInstance Win32_PerfFormattedData_PerfProc_Process -ErrorAction SilentlyContinue |
      Where-Object { $ids -contains $_.IDProcess } | Select-Object IDProcess,WorkingSetPrivate)
    @{ engine = $engine; processes = $processes } | ConvertTo-Json -Compress -Depth 4
  `
  const { stdout } = await run('powershell.exe',['-NoProfile','-Command',command],{windowsHide:true,timeout:22000})
  return JSON.parse(stdout)
}
let error
try {
  const overlay = await poll(() => desktop.windows().find(p => p.url().includes('view=overlay')))
  const canvas = overlay.locator('canvas[data-ready="true"]')
  await canvas.waitFor()
  results.startupMillis = Math.round(performance.now()-started)
  const pose = () => canvas.getAttribute('data-pose')
  const fps = () => canvas.getAttribute('data-fps')
  await desktop.evaluate(() => { Math.random = () => .82 })
  await wait(2100)
  results.host.webgl = await overlay.evaluate(() => {
    const gl = document.querySelector('canvas').getContext('webgl2')
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
  })
  async function sample(name, loops, length) {
    const rows = []
    let previous = await metrics()
    let start = performance.now()
    for (let i=0;i<loops;i++) {
      await wait(length)
      const current = await metrics()
      const now = performance.now()
      const raw = current.reduce((total,row) => total + (row.seconds === undefined ? 0 : Math.max(0,row.seconds - (previous.find(p=>p.pid===row.pid)?.seconds ?? row.seconds))),0)
      rows.push({ pose:await pose(), fps:Number(await fps()), cpuPercent:100*raw/((now-start)/1000)/availableParallelism(),
        electronPercent:current.reduce((a,b)=>a+b.percent,0), workingMiB:current.reduce((a,b)=>a+b.workingKiB,0)/1024 })
      previous = current
      start = now
    }
    const os = await counters(previous.map(p=>p.pid)).catch(error => ({ processes:[], engine:[], counterError:error.killed ? 'Windows counter query timed out' : String(error) }))
    results.scenarios[name] = { samples:rows, privateWorkingMiB:os.processes.length ? os.processes.reduce((t,p)=>t+Number(p.WorkingSetPrivate),0)/1048576 : null, gpuEngines:os.engine, counterError:os.counterError }
  }
  await sample('idle',8,1000)
  const open = async () => {
    await desktop.evaluate(({ app })=>app.emit('second-instance'))
    const window = await poll(()=>desktop.windows().find(p=>p.url().includes('view=settings')))
    await window.getByRole('heading',{name:'General'}).waitFor()
    return window
  }
  const closeSettings = () => desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(w=>w.isFocusable()).close())
  let settings = await open()
  await desktop.evaluate(() => { Math.random = () => .4 })
  await settings.evaluate(async () => {
    await window.desktop.setting('sleep',false)
    await window.desktop.setting('autonomous',true)
    await window.desktop.setting('frequency',3)
    await window.desktop.setting('roaming',true)
  })
  await closeSettings()
  await poll(async()=>await pose() === 'Walk')
  await sample('walking',3,620)
  settings = await open()
  await settings.evaluate(async () => {
    await window.desktop.setting('visible',false)
    await window.desktop.setting('roaming',false)
  })
  await closeSettings()
  await wait(1100)
  await sample('hidden',5,1000)
  settings = await open()
  await settings.evaluate(async () => {
    await window.desktop.setting('quality','eco')
    await window.desktop.setting('visible',true)
    await window.desktop.setting('autonomous',false)
  })
  await closeSettings()
  await desktop.evaluate(() => { Math.random = () => .82 })
  await wait(1800)
  await sample('eco',5,1000)
} catch (caught) { error = caught; results.error = String(caught) }
finally {
  const process = desktop.process()
  const exit = new Promise(resolve=>process.once('exit',resolve))
  await desktop.evaluate(({ app })=>{ setTimeout(()=>app.quit(),100) }).catch(()=>{})
  await Promise.race([exit,wait(5000)])
  if (process.exitCode === null) process.kill()
  await writeFile(out,JSON.stringify(results,null,2))
  console.log(JSON.stringify({startup:results.startupMillis,host:results.host,scenarios:Object.keys(results.scenarios),error:results.error}))
}
if (error) throw error
