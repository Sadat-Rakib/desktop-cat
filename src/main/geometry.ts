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
