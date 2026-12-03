/** How busy the meadow gets. The meadow shows a rotating sample of ideas, never one rabbit per idea. */
export type ScreenClass = 'mobile' | 'tablet' | 'desktop'

export const POPULATION: Record<ScreenClass, { target: [number, number]; max: number }> = {
  desktop: { target: [5, 6], max: 8 },
  tablet: { target: [3, 4], max: 6 },
  mobile: { target: [2, 3], max: 4 },
}

export const SPAWN = {
  /** delay before the first rabbit appears */
  first: [500, 1200] as [number, number],
  /** gap between arrivals while the meadow fills up */
  gap: [1800, 4200] as [number, number],
  /** wait after a rabbit leaves (caught or not) before a replacement arrives */
  replace: [3000, 8000] as [number, number],
  /** how often an uncaught rabbit may wander off by itself */
  wander: [30000, 60000] as [number, number],
  /** keep new arrivals this far (screen px) from the pointer and the controls */
  clearance: 90,
}

export const THOUGHTS = {
  /** a rabbit's first thought comes this long after it arrives */
  firstAfter: [15000, 35000] as [number, number],
  /** how long a thought stays up */
  visible: [4000, 6000] as [number, number],
  /** minimum quiet time for a rabbit after its thought fades (plus up to `cooldownJitter`) */
  cooldown: 20000,
  cooldownJitter: 15000,
  /** two rabbits never start thinking within this long of each other */
  stagger: 3000,
  max: { desktop: 2, tablet: 2, mobile: 1 } as Record<ScreenClass, number>,
}

export function screenClass(width: number): ScreenClass {
  if (width < 640) return 'mobile'
  if (width < 1024) return 'tablet'
  return 'desktop'
}
