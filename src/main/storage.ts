import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { freshPet, localDay, settingsFrom, type Saved } from '../shared/model'

export class Storage {
  readonly data: Saved
  private timer?: NodeJS.Timeout

  constructor(private readonly path: string, now = Date.now()) {
    let raw: Partial<Saved> = {}
    try {
      const stored = JSON.parse(readFileSync(path, 'utf8'))
      if (stored && typeof stored === 'object') raw = stored
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error('Preferences could not be read', error)
    }
    this.data = {
      ...raw,
      settings: settingsFrom(raw.settings),
      pet: { ...freshPet, ...raw.pet },
      tasks: Array.isArray(raw.tasks) ? raw.tasks : [],
      snoozes: Array.isArray(raw.snoozes) ? raw.snoozes : [],
      delivered: raw.delivered ?? {},
      stats: raw.stats?.date === localDay(now) ? raw.stats : { date: localDay(now), interactions: 0, focus: 0 },
    }
  }

  queue() {
    if (this.timer) return
    this.timer = setTimeout(() => this.flush(), 500)
  }

  flush() {
    clearTimeout(this.timer)
    this.timer = undefined
    try {
      mkdirSync(dirname(this.path), { recursive: true })
      writeFileSync(this.path + '.tmp', JSON.stringify(this.data, null, 2), 'utf8')
      renameSync(this.path + '.tmp', this.path)
    } catch (error) {
      console.error('Preferences could not be saved', error)
    }
  }
}
