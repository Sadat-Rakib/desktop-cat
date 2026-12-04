import { existsSync } from 'node:fs'
import { spawn, type ChildProcessByStdio } from 'node:child_process'
import { createInterface, type Interface } from 'node:readline'
import type { Readable } from 'node:stream'
import { screen } from 'electron'
import type { Rectangle } from './geometry'

export class WindowsAwareness {
  available = false
  private disposed = false
  private child?: ChildProcessByStdio<null, Readable, null>
  private lines?: Interface
  constructor(executable: string, update: (fullscreen: boolean, active?: Rectangle) => void, status: () => void) {
    if (process.platform !== 'win32' || !existsSync(executable)) return
    const child = spawn(executable, [], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true })
    this.child = child
    const unavailable = () => {
      if (this.disposed) return
      this.available = false
      update(false)
      status()
    }
    child.on('error', unavailable)
    child.on('exit', unavailable)
    this.lines = createInterface({ input: child.stdout })
    this.lines.on('line', line => {
      if (this.disposed) return
      const [flag, x, y, width, height] = line.split(' ').map(Number)
      if (![flag, x, y, width, height].every(Number.isFinite)) return
      if (!this.available) { this.available = true; status() }
      update(flag === 1, width > 0 && height > 0 ? screen.screenToDipRect(null, { x, y, width, height }) : undefined)
    })
  }
  destroy() {
    this.disposed = true
    this.lines?.close()
    this.child?.kill()
  }
}
