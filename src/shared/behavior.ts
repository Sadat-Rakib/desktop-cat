import type { Action, Pet, Pose, Settings } from './model'

const cap = (v: number) => Math.max(0, Math.min(100, v))
export const actions: Record<Exclude<Action, 'pin' | 'roam'>, { pose: Pose; seconds: number }> = {
  pet: { pose: 'Pet', seconds: 3 }, feed: { pose: 'Eat', seconds: 6 }, water: { pose: 'Drink', seconds: 5 },
  play: { pose: 'Play', seconds: 6 }, wave: { pose: 'Wave', seconds: 3 }, sit: { pose: 'SitDown', seconds: 1.2 }, sleep: { pose: 'Lie', seconds: 2.2 },
}
export function updatePet(pet: Pet, minutes: number, sleeping: boolean, action?: Action): Pet {
  const hunger = cap(pet.hunger + minutes * 0.08 - (action === 'feed' ? 28 : 0))
  const thirst = cap(pet.thirst + minutes * 0.12 - (action === 'water' ? 32 : 0))
  const energy = cap(pet.energy + minutes * (sleeping ? 0.9 : -0.09) - (action === 'play' ? 5 : 0))
  const happiness = cap(pet.happiness - minutes * 0.02 + (action === 'play' ? 12 : action ? 5 : 0))
  const affection = cap(pet.affection + (action === 'pet' ? 8 : action ? 2 : 0))
  const mood = sleeping ? 'Sleepy' : hunger > 75 ? 'Hungry' : thirst > 75 ? 'Thirsty' : happiness > 82 ? 'Happy' : 'Content'
  return { hunger, thirst, energy, happiness, affection, mood }
}
const personalityDelay: Record<string, number> = { playful: 11, calm: 24, lazy: 52, focus: 80 }
export function nextDelay(settings: Settings, random: number): number {
  return (personalityDelay[settings.personality] ?? 24) * (0.65 + random * 0.7) / settings.frequency * 1000
}
export function choosePose(settings: Settings, pet: Pet, idle: number, hour: number, chance: number): Pose {
  if (settings.sleep && (idle >= 300 || pet.energy < 18 || ((hour >= 23 || hour < 6) && chance < 0.65))) return 'Lie'
  if (!settings.autonomous || settings.focus || settings.personality === 'focus') return chance < 0.45 ? 'SitDown' : 'Idle'
  if (pet.hunger > 65 && chance < 0.23) return 'Eat'
  if (pet.thirst > 65 && chance < 0.3) return 'Drink'
  if (settings.roaming && !settings.pinned && chance < 0.55 && settings.personality !== 'lazy') return chance < 0.13 ? 'Run' : 'Walk'
  if (settings.cute && chance > 0.76) {
    if (chance > .97) return 'Jump'
    if (chance > .93) return 'Groom'
    if (chance > .89) return 'Yawn'
    if (chance > .84) return 'Stretch'
    return chance > .80 ? 'Tail' : 'Tilt'
  }
  if (settings.toys && settings.personality === 'playful' && chance < 0.67) return 'Play'
  return chance < 0.73 ? 'SitDown' : 'Idle'
}
