import { _electron as electron } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const pause = ms => new Promise(resolve => setTimeout(resolve,ms))
const profile = resolve('work','stress-profile-'+Date.now())
await mkdir(profile,{recursive:true})
await writeFile(resolve(profile,'preferences.json'),JSON.stringify({settings:{greeting:false,fullscreen:false,autonomous:false,mousePetting:false}}))
const desktop = await electron.launch({args:[resolve('.'),'--settings'],env:{...process.env,DESKTOP_CAT_TEST_PROFILE:profile}})
const result = {cycles:0,actions:0,settingsChanges:0,memory:[],poses:[],errors:[]}
const ready = Date.now()
let problem
try {
  while (desktop.windows().filter(win=>win.url().includes('view=')).length < 2 && Date.now()-ready < 15000) await pause(50)
  const dashboard = desktop.windows().find(win=>win.url().includes('view=settings'))
  const overlay = desktop.windows().find(win=>win.url().includes('view=overlay'))
  assert.ok(dashboard && overlay)
  for (const page of [dashboard,overlay]) {
    page.on('pageerror',error=>result.errors.push(String(error)))
    page.on('crash',()=>result.errors.push('Renderer crashed'))
  }
  const canvas = overlay.locator('canvas[data-ready="true"]')
  await canvas.waitFor()
  const start = Date.now()
  const cycle = ['pet','feed','water','play','wave']
  const observed = new Set()
  for (let iteration=0;iteration<42;iteration++) {
    const action = cycle[iteration%cycle.length]
    await dashboard.evaluate(async values=>{
      const [action,index] = values
      await window.desktop.setting('size',145+(index*13)%115)
      await window.desktop.setting('shadows',index%3!==0)
      await window.desktop.action(action)
    },[action,iteration])
    result.actions++
    result.settingsChanges+=2
    if (iteration%7===0) {
      await dashboard.evaluate(async ()=>{
        await window.desktop.setting('visible',false)
        await new Promise(resolve=>setTimeout(resolve,250))
        await window.desktop.setting('visible',true)
      })
      result.settingsChanges+=2
    }
    await pause(2650)
    observed.add(await canvas.getAttribute('data-pose'))
    result.cycles++
    if (iteration%10 === 9 || iteration===41) {
      const metrics = await desktop.evaluate(({app})=>app.getAppMetrics().map(p=>({type:p.type,workingKiB:p.memory.workingSetSize})))
      result.memory.push({cycle:iteration+1,workingMiB:metrics.reduce((total,p)=>total+p.workingKiB,0)/1024})
    }
  }
  result.elapsedSeconds = Math.round((Date.now()-start)/1000)
  result.poses = [...observed]
  assert.equal(result.errors.length,0)
  const data = await dashboard.evaluate(()=>window.desktop.dashboard())
  assert.equal(data.stats.interactions,result.actions)
} catch (error) { problem=error; result.errors.push(String(error)) }
finally {
  const child=desktop.process()
  const exited=new Promise(resolve=>child.once('exit',resolve))
  await desktop.evaluate(({app})=>{setTimeout(()=>app.quit(),100)}).catch(()=>{})
  await Promise.race([exited,pause(5000)])
  if (child.exitCode===null) child.kill()
  await writeFile(resolve('docs/windows/stress.json'),JSON.stringify(result,null,2))
  console.log(JSON.stringify(result))
}
if (problem) throw problem
