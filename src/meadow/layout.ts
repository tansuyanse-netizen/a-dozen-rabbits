import { MEADOW } from '../lib/assets'

/** Positions in the meadow are kept in artwork pixels, then mapped to the screen. */
export interface Point {
  x: number
  y: number
}

export interface Burrow {
  id: string
  /** centre of the hole's bottom edge, where rabbits disappear */
  x: number
  y: number
  /** hole width in artwork pixels */
  w: number
}

export const BURROWS: Burrow[] = [
  { id: 'west', x: 194, y: 583, w: 89 },
  { id: 'east', x: 1320, y: 460, w: 81 },
  { id: 'front', x: 1211, y: 769, w: 141 },
]

const FOCUS_BURROW = BURROWS[2]

export const GROUND = { top: 478, bottom: 842, left: 30, right: MEADOW.w - 30 }

export interface Viewport {
  width: number
  height: number
  scale: number
  offsetX: number
  offsetY: number
  /** visible part of the artwork, in artwork pixels */
  visible: { left: number; right: number; top: number; bottom: number }
}

/** "cover" fit: fills the screen, keeps proportions, crops more sky than grass. */
export function computeViewport(width: number, height: number): Viewport {
  const scale = Math.max(width / MEADOW.w, height / MEADOW.h)
  // on narrow screens, keep the big front burrow in view rather than the empty middle
  const half = width / scale / 2
  const centreX = Math.min(MEADOW.w - half, Math.max(half, MEADOW.w / 2, FOCUS_BURROW.x + 150 - half))
  const offsetX = width / 2 - centreX * scale
  const offsetY = (height - MEADOW.h * scale) * 0.65
  return {
    width,
    height,
    scale,
    offsetX,
    offsetY,
    visible: {
      left: -offsetX / scale,
      right: (width - offsetX) / scale,
      top: -offsetY / scale,
      bottom: (height - offsetY) / scale,
    },
  }
}

export const toScreen = (vp: Viewport, p: Point): Point => ({ x: vp.offsetX + p.x * vp.scale, y: vp.offsetY + p.y * vp.scale })
export const toArt = (vp: Viewport, p: Point): Point => ({ x: (p.x - vp.offsetX) / vp.scale, y: (p.y - vp.offsetY) / vp.scale })

/** Rabbits further up the hill are drawn smaller. */
export function depthScale(y: number): number {
  const t = Math.min(1, Math.max(0, (y - GROUND.top) / (GROUND.bottom - GROUND.top)))
  return 0.6 + 0.4 * t
}

/** Walkable area currently on screen, with room for the UI along the edges. */
export function walkable(vp: Viewport) {
  const margin = 70
  const bottomUi = 70 / vp.scale
  return {
    left: Math.max(GROUND.left, vp.visible.left + margin / vp.scale),
    right: Math.min(GROUND.right, vp.visible.right - margin / vp.scale),
    top: Math.max(GROUND.top, vp.visible.top + 120 / vp.scale),
    bottom: Math.min(GROUND.bottom, vp.visible.bottom - bottomUi),
  }
}

export function visibleBurrows(vp: Viewport): Burrow[] {
  const area = walkable(vp)
  return BURROWS.filter((b) => b.x > area.left && b.x < area.right && b.y < vp.visible.bottom - 40 / vp.scale)
}
