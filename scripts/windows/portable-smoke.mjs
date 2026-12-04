import { chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const pause = ms => new Promise(resolve=>setTimeout(resolve,ms))
const getPort = () => new Promise((resolve,reject)=>{
  const server=createServer()
  server.on('error',reject)
  server.listen(0,'127.0.0.1',()=>{ const port=server.address().port; server.close(()=>resolve(port)) })
})
const debug=await getPort()
const inspect=await getPort()
const profile=resolve('work','portable-profile-'+Date.now())
await mkdir(profile,{recursive:true})
await writeFile(resolve(profile,'preferences.json'),JSON.stringify({settings:{greeting:false,roaming:false,fullscreen:false}}))
const exe=resolve(process.argv[2] || 'release/Desktop Cat 0.1.0.exe')
const child=spawn(exe,['--settings','--remote-debugging-port='+debug,'--remote-debugging-address=127.0.0.1','--inspect=127.0.0.1:'+inspect],{
  windowsHide:true,stdio:'ignore',env:{...process.env,DESKTOP_CAT_TEST_PROFILE:profile},
})
const exited=new Promise(resolve=>child.once('exit',resolve))
const report={ launched:false, render:false, setupWindow:false, exited:false }
async function waitFor(call, timeout=35000) {
  const end=Date.now()+timeout
  while (Date.now()<end) {
    const value=await call().catch(()=>undefined)
    if (value) return value
    await pause(150)
  }
  throw new Error('Portable application did not expose an expected local test endpoint')
}
let browser
let processId
let failure
const request = (socket,id,expression) => new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(new Error('Main-process test session timed out')),5000)
  const listener=event=>{
    const message=JSON.parse(event.data)
    if (message.id!==id) return
    clearTimeout(timer)
    socket.removeEventListener('message',listener)
    if (message.error || message.result.exceptionDetails) reject(new Error(JSON.stringify(message.error ?? message.result.exceptionDetails)))
    else resolve(message.result.result.value)
  }
  socket.addEventListener('message',listener)
  socket.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,returnByValue:true}}))
})
let socket
try {
  const [target]=await waitFor(async()=>await(await fetch('http://127.0.0.1:'+inspect+'/json/list')).json())
  socket=new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve,reject)=>{
    socket.addEventListener('open',resolve,{once:true})
    socket.addEventListener('error',reject,{once:true})
  })
  processId=await request(socket,1,'process.pid')
  report.launched=true
  browser=await waitFor(async()=>{
    const available=await fetch('http://127.0.0.1:'+debug+'/json/version')
    return available.ok ? await chromium.connectOverCDP('http://127.0.0.1:'+debug) : undefined
  })
  const page=async name=>await waitFor(async()=>browser.contexts().flatMap(context=>context.pages()).find(page=>page.url().includes('view='+name)))
  const settings=await page('settings')
  await settings.getByRole('heading',{name:'General'}).waitFor()
  assert.equal(await settings.evaluate(async()=>(await window.desktop.dashboard()).version),'0.1.0')
  report.setupWindow=true
  const overlay=await page('overlay')
  await overlay.locator('canvas[data-ready="true"]').waitFor()
  assert.equal(await overlay.getByRole('alert').count(),0)
  report.render=true
} catch (error) { failure=error; report.error=String(error) }
finally {
  if (socket?.readyState===WebSocket.OPEN) {
    await request(socket,2,'Boolean(setTimeout(() => process.mainModule.require("electron").app.quit(), 150))').catch(error=>{ report.quitError=String(error) })
    socket.close()
  }
  const status=await Promise.race([exited,pause(7000).then(()=>null)])
  report.exited=status===0
  if (!report.exited) {
    if (processId) try { process.kill(processId) } catch {}
    if (child.exitCode===null) child.kill()
  }
  await browser?.close().catch(()=>{})
  await writeFile(resolve('docs/windows/portable.json'),JSON.stringify(report,null,2))
  console.log(JSON.stringify(report))
}
if (failure) throw failure
assert.equal(report.exited,true,'Portable app did not exit cleanly')
