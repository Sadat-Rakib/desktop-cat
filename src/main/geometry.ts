import type { Point } from '../shared/model'

export type Rectangle = Point & { width: number; height: number }
export const constrain = (v: number, low: number, high: number) => Math.max(low, Math.min(v, Math.max(low, high)))
export function clampOverlay(point: Point, area: Rectangle, size: Rectangle): Point {
  return {
    x: Math.round(constrain(point.x, area.x, area.x + area.width - size.width)),
    y: Math.round(constrain(point.y, area.y, area.y + area.height - size.height)),
  }
}
export function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}
export function approach(a: Point, b: Point, step: number): Point {
  const remaining = distance(a, b)
  if (remaining <= step) return b
  return { x: a.x + (b.x - a.x) * step / remaining, y: a.y + (b.y - a.y) * step / remaining }
}
/** Where to stroll next: always a real walk (at least a body length), turning back when the screen edge is close. */
export function strollX(x: number, area: Rectangle, width: number, side: number, amount: number) {
  const low = area.x, high = Math.max(area.x, area.x + area.width - width)
  const shortest = Math.min(width, (high - low) / 2), longest = Math.max(shortest, area.width * 0.45)
  const step = shortest + (longest - shortest) * amount
  const direction = side < 0.5 ? -1 : 1
  const room = direction < 0 ? x - low : high - x
  return constrain(x + (room >= shortest ? direction : -direction) * step, low, high)
}
