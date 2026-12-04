import { localDay, messages, type Notice, type Saved, type Settings } from './model'

const minute = 60_000
const intervals = { water: 'waterMinutes', break: 'breakInterval', eyes: 'eyesMinutes', stretch: 'stretchMinutes' } as const
const clocks = { breakfast: 'breakfastAt', lunch: 'lunchAt', dinner: 'dinnerAt', bedtime: 'bedtimeAt' } as const
export function isQuiet(settings: Settings, date: Date) {
  if (!settings.quiet) return false
  const clock = [date.getHours(), date.getMinutes()].map(v => String(v).padStart(2, '0')).join(':')
  return settings.quietStart <= settings.quietEnd
    ? clock >= settings.quietStart && clock < settings.quietEnd
    : clock >= settings.quietStart || clock < settings.quietEnd
}
export function dueNotices(saved: Saved, now: number, activeSince: number, lastResume: number): Notice[] {
  const date = new Date(now)
  const s = saved.settings
  if (!s.reminders || s.dnd || isQuiet(s, date)) return []
  const session = saved.session
  const candidates: Notice[] = []
  if (session && session.ends <= now) candidates.push({ id: 'session', due: session.ends, text: session.type === 'focus' ? 'Focus session complete. You did it!' : 'Break complete. Ready when you are.' })
  if (s.focus) return candidates
  candidates.push(...saved.snoozes.filter(n => n.due <= now && n.due >= now - 20 * minute))
  candidates.push(...saved.tasks.filter(n => n.due <= now && n.due >= now - 20 * minute && !(n.id in saved.delivered)))
  for (const [id, key] of Object.entries(intervals) as [keyof typeof intervals, typeof intervals[keyof typeof intervals]][]) {
    const due = Math.max(activeSince, lastResume, saved.delivered[id] ?? 0) + s[key] * minute
    if (s[id] && due <= now && !saved.snoozes.some(item => item.id === id)) candidates.push({ id, due, text: messages[id] })
  }
  for (const [kind, key] of Object.entries(clocks) as [keyof typeof clocks, typeof clocks[keyof typeof clocks]][]) {
    const [hours, minutes] = s[key].split(':').map(Number)
    const due = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hours, minutes).getTime()
    const id = kind + '-' + localDay(now)
    if (s[kind] && due <= now && due >= now - 10 * minute && due >= lastResume && !(id in saved.delivered)) candidates.push({ id, due, text: messages[kind] })
  }
  return candidates.sort((first, second) => first.due - second.due)
}
