export const reminderNames = ['water', 'break', 'eyes', 'stretch', 'breakfast', 'lunch', 'dinner', 'bedtime'] as const
export type ReminderName = typeof reminderNames[number]
export const messages: Record<ReminderName, string> = {
  water: 'Water break?', break: 'Time to take a short break.', eyes: 'Give your eyes a little rest!',
  stretch: 'A good time to stand up and stretch.', breakfast: 'Time for breakfast.',
  lunch: 'Time to grab something to eat.', dinner: 'Time for dinner.',
  bedtime: 'You’ve done enough for today. Get some sleep.',
}
export const defaults = {
  name: 'Miso', startup: false, visible: true, top: true, monitor: 'auto', size: 210,
  lighting: 1, shadows: true, quality: 'balanced', fps: 30, batterySaver: true, pauseHidden: true,
  sounds: false, bubble: 'cream', personality: 'calm', speed: 1, frequency: 1,
  sleep: true, tracking: true, mousePetting: true, autonomous: true, cute: true, toys: true, celebrations: true,
  fullscreen: true, activeWindow: false, pinned: false, rest: 'right', roaming: true, reminders: true,
  focus: false, dnd: false, greeting: true, quiet: false, quietStart: '22:00', quietEnd: '07:00',
  snooze: 10, focusMinutes: 25, breakMinutes: 5,
  water: false, break: false, eyes: false, stretch: false, breakfast: false, lunch: false, dinner: false,
  bedtime: false, waterMinutes: 60, breakInterval: 60, eyesMinutes: 20, stretchMinutes: 90,
  breakfastAt: '08:00', lunchAt: '12:00', dinnerAt: '18:00', bedtimeAt: '22:30',
}
export type Settings = typeof defaults
export const enums: Partial<Record<keyof Settings, string[]>> = {
  quality: ['eco', 'balanced', 'high'], bubble: ['cream', 'dark'],
  personality: ['playful', 'calm', 'lazy', 'focus'], rest: ['left', 'right', 'center'],
}
export const ranges: Partial<Record<keyof Settings, [number, number]>> = {
  size: [120, 420], lighting: [0.3, 2], fps: [15, 60], speed: [0.4, 2],
  frequency: [0.25, 3], snooze: [1, 120], focusMinutes: [1, 120], breakMinutes: [1, 60],
  waterMinutes: [5, 480], breakInterval: [5, 480], eyesMinutes: [5, 480], stretchMinutes: [5, 480],
}
export const isClock = (value: string) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)
export function settingsFrom(input: unknown): Settings {
  const safe = { ...defaults }
  if (!input || typeof input !== 'object') return safe
  for (const key of Object.keys(defaults) as (keyof Settings)[]) {
    const raw = (input as Record<string, unknown>)[key]
    const variants = enums[key]
    const range = ranges[key]
    if (typeof raw !== typeof defaults[key]) continue
    if (typeof raw === 'number' && (!Number.isFinite(raw) || (range && (raw < range[0] || raw > range[1])))) continue
    if (typeof raw === 'string') {
      if (variants && !variants.includes(raw)) continue
      if (isClock(defaults[key] as string) && !isClock(raw)) continue
      if (!raw.trim() || raw.length > 40) continue
    }
    Object.assign(safe, { [key]: raw })
  }
  return safe
}
export type Action = 'pet' | 'feed' | 'water' | 'play' | 'wave' | 'sit' | 'sleep' | 'pin' | 'roam'
export type Pose = 'Idle' | 'Walk' | 'Run' | 'Turn' | 'Jump' | 'Land' | 'Sit' | 'Lie' | 'Sleep' | 'Stretch' | 'Yawn' | 'Groom' | 'Tail' | 'Wave' | 'Pet' | 'Tilt' | 'Happy' | 'Eat' | 'Drink' | 'Play' | 'Stand' | 'Wake' | 'SitDown' | 'PetSit' | 'PetLie'
export type Point = { x: number; y: number }
export type Task = { id: string; text: string; due: number }
export type Notice = { id: string; text: string; due: number }
export type Pet = { happiness: number; energy: number; hunger: number; thirst: number; affection: number; mood: string }
export type Session = { type: 'focus' | 'break'; ends: number }
export type Saved = { settings: Settings; pet: Pet; position?: Point; tasks: Task[]; snoozes: Notice[]; delivered: Record<string, number>; session?: Session; stats: { date: string; interactions: number; focus: number } }
export type Dashboard = Saved & { displays: { id: string; name: string }[]; version: string; systemAwareness: boolean }
export type View = { pose: Pose; facing: number; cursor: Point; settings: Settings; notice?: Notice; visible: boolean; battery: boolean; reacting: boolean }
export const freshPet: Pet = { happiness: 75, energy: 85, hunger: 15, thirst: 15, affection: 30, mood: 'Content' }
export const localDay = (at: number) => {
  const date = new Date(at)
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].join('-')
}
export interface DesktopAPI {
  dashboard(): Promise<Dashboard>
  setting(key: keyof Settings, value: string | number | boolean): Promise<void>
  action(action: Action): Promise<void>
  task(text: string, due: number): Promise<void>
  removeTask(id: string): Promise<void>
  timer(type: 'focus' | 'break' | 'stop'): Promise<void>
  reset(type: 'position' | 'settings'): Promise<void>
  onDashboard(callback: (state: Dashboard) => void): () => void
  onView(callback: (view: View) => void): () => void
  model(): Promise<Uint8Array>
  hit(yes: boolean): void
  stroke(): void
  drag(type: 'start' | 'move' | 'end' | 'cancel', point: Point): void
  menu(): void
  respond(type: 'ack' | 'dismiss' | 'snooze'): void
  ready(): void
}
declare global { interface Window { desktop: DesktopAPI } }
