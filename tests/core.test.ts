import { describe, expect, it } from 'vitest'
import { clampOverlay, approach, strollX } from '../src/main/geometry'
import { choosePose, updatePet } from '../src/shared/behavior'
import { defaults, freshPet, localDay, settingsFrom, type Saved } from '../src/shared/model'
import { dueNotices, isQuiet } from '../src/shared/schedule'
import { Storage } from '../src/main/storage'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const morning = new Date(2026, 5, 10, 8, 1).getTime()
const newSave = (): Saved => ({
  settings: { ...defaults }, pet: { ...freshPet }, tasks: [], snoozes: [], delivered: {},
  stats: { date: localDay(morning), interactions: 0, focus: 0 },
})

describe('settings and pet', () => {
  it('validates configuration types, ranges, clocks, enum values, and missing fields', () => {
    expect(settingsFrom({ name: 'Cleo', size: Infinity, roaming: 'true', bedtimeAt: '29:00', quality: 'banana' })).toEqual({ ...defaults, name: 'Cleo' })
  })
  it('makes feeding, thirst, sleep and affection independent and bounded', () => {
    expect(updatePet({ ...freshPet, hunger: 10 }, 0, false, 'feed').hunger).toBe(0)
    expect(updatePet(freshPet, 0, false, 'water').thirst).toBe(0)
    expect(updatePet(freshPet, 50, true).energy).toBe(100)
    expect(updatePet(freshPet, 0, false, 'pet').affection).toBe(38)
    expect(updatePet(freshPet, 9999, false).hunger).toBe(100)
  })
  it('honors pinning, sleep, and focus in autonomous selection', () => {
    expect(choosePose(defaults, freshPet, 2, 14, .2)).toBe('Walk')
    expect(choosePose(defaults, freshPet, 350, 14, .3)).toBe('Lie')
    expect(choosePose({ ...defaults, pinned: true }, freshPet, 2, 14, .2)).toBe('SitDown')
    expect(choosePose({ ...defaults, focus: true }, freshPet, 2, 14, .7)).toBe('Idle')
  })
  it('clamps a character to a negative-coordinate monitor and advances without overshoot', () => {
    expect(clampOverlay({ x: -2100, y: 1200 }, { x: -1920, y: -50, width: 1920, height: 1040 }, { x: 0, y: 0, width: 250, height: 230 })).toEqual({ x: -1920, y: 760 })
    expect(approach({ x: 0, y: 0 }, { x: 3, y: 4 }, 2.5)).toEqual({ x: 1.5, y: 2 })
  })
  it('persists settings and pet state through an atomic save and restart', () => {
    const folder = mkdtempSync(join(tmpdir(), 'desktop-cat-'))
    try {
      const file = join(folder, 'preferences.json')
      const store = new Storage(file, morning)
      store.data.settings.name = 'Cleo'
      store.data.pet = updatePet(store.data.pet, 0, false, 'pet')
      store.flush()
      const restored = new Storage(file, morning)
      expect(restored.data.settings.name).toBe('Cleo')
      expect(restored.data.pet.affection).toBe(38)
    } finally { rmSync(folder, { recursive: true }) }
  })
})

describe('reminder scheduling', () => {
  it('handles midnight quiet hours, DND, and focus suppression', () => {
    const data = newSave()
    data.settings.quiet = true
    expect(isQuiet(data.settings, new Date(2026, 5, 10, 23))).toBe(true)
    expect(isQuiet(data.settings, new Date(2026, 5, 10, 6))).toBe(true)
    expect(isQuiet(data.settings, new Date(morning))).toBe(false)
    data.settings.dnd = true
    data.settings.water = true
    expect(dueNotices(data, morning, morning - 3600000, 0)).toEqual([])
    data.settings.dnd = false
    data.settings.focus = true
    data.session = { type: 'focus', ends: morning - 1 }
    expect(dueNotices(data, morning, morning - 3600000, 0).map(n => n.id)).toEqual(['session'])
  })
  it('avoids duplicate, stale and missed meal alerts', () => {
    const saved = newSave()
    saved.settings.breakfast = true
    const id = 'breakfast-' + localDay(morning)
    expect(dueNotices(saved, morning, morning, morning - 20*60000).map(n => n.id)).toEqual([id])
    saved.delivered[id] = morning
    expect(dueNotices(saved, morning, morning, 0)).toEqual([])
    delete saved.delivered[id]
    expect(dueNotices(saved, morning, morning, morning)).toEqual([])
    expect(dueNotices(saved, morning + 30*60000, morning, 0)).toEqual([])
  })
  it('delivers personal reminders and snoozes in due order', () => {
    const data = newSave()
    data.tasks = [{ id: 'a', due: morning - 2000, text: 'Call' }]
    data.snoozes = [{ id: 'water', due: morning - 3000, text: 'Water break?' }]
    expect(dueNotices(data, morning, morning, 0).map(n => n.id)).toEqual(['water','a'])
    data.delivered.a = morning
    expect(dueNotices(data, morning, morning, 0).map(n => n.id)).toEqual(['water'])
  })
})

it('packages the supplied textured mesh, skeleton, and all required actions in a valid GLB container', () => {
  const bytes = readFileSync(resolve('assets/processed/cat.glb'))
  expect(bytes.toString('ascii', 0, 4)).toBe('glTF')
  expect(bytes.readUInt32LE(4)).toBe(2)
  expect(bytes.readUInt32LE(8)).toBe(bytes.length)
  const chunkLength = bytes.readUInt32LE(12)
  const model = JSON.parse(bytes.toString('utf8', 20, 20 + chunkLength))
  expect(model.meshes).toHaveLength(9)
  expect(model.images).toHaveLength(1)
  expect(model.skins[0].joints).toHaveLength(44)          // 12 of them in the tail, so it bends in a curve
  const names = model.nodes.map((node: { name: string }) => node.name)
  expect(names).toEqual(expect.arrayContaining(['Toy', 'Bowl', 'Head']))
  const inventory = Object.keys({ Idle:1, Walk:1, Run:1, Turn:1, Jump:1, Land:1, Sit:1, Lie:1, Sleep:1, Stretch:1, Yawn:1, Groom:1, Tail:1, Wave:1, Pet:1, Tilt:1, Happy:1, Eat:1, Drink:1, Play:1, Stand:1, Wake:1, SitDown:1, PetSit:1, PetLie:1 }).sort()
  expect(model.animations.map((clip: { name: string }) => clip.name).sort()).toEqual(inventory)
  for (const clip of model.animations) expect(clip.channels.length).toBeGreaterThanOrEqual(27)
})

it('strolls at least a body length and never leaves the screen', () => {
  const area = { x: 100, y: 0, width: 1500, height: 800 }
  for (let x = 100; x <= 1260; x += 40) for (const side of [0, 0.9]) for (const amount of [0, 0.5, 1]) {
    const to = strollX(x, area, 340, side, amount)
    expect(Math.abs(to - x)).toBeGreaterThanOrEqual(339)
    expect(to).toBeGreaterThanOrEqual(100)
    expect(to).toBeLessThanOrEqual(1260)
  }
})
it('uses the gait speeds and clip lengths the animations were made with', () => {
  const made = JSON.parse(readFileSync(resolve('assets/processed/clips.json'), 'utf8'))
  const source = readFileSync(resolve('src/main/companion.ts'), 'utf8')
  expect(source).toContain(`Walk: ${made.walkSpeed.toFixed(4)}, Run: ${made.runSpeed.toFixed(4)}`)
  const lengths = source.slice(source.indexOf('clipLengths'), source.indexOf('gaitSpeed'))
  for (const [, clip, ms] of lengths.matchAll(/(\w+): (\d+)/g)) expect([clip, Number(ms)]).toEqual([clip, made.clips[clip]])
})
