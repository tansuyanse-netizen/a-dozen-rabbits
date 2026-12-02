import manifest from '../generated/asset-manifest.json'

const BASE = `${import.meta.env.BASE_URL}assets/`

export const asset = (path: string) => BASE + path

export interface SpriteInfo {
  src: string
  /** file pixels */
  w: number
  h: number
  /** size as drawn on the original sheet, so sprites keep their relative scale */
  sheetW: number
  sheetH: number
}

type SpriteKey = keyof typeof manifest.sprites

export function sprite(path: SpriteKey): SpriteInfo {
  return { src: asset(path), ...manifest.sprites[path] }
}

export const MEADOW = {
  w: manifest.meadow.w,
  h: manifest.meadow.h,
  src: asset('environment/meadow.jpg'),
  clearSkySrc: asset('environment/meadow-clear-sky.jpg'),
}

export const CLOUDS = Object.entries(manifest.clouds).map(([name, pos]) => ({
  name,
  src: asset(`environment/clouds/${name}.png`),
  x: pos.x,
  y: pos.y,
  w: pos.w,
  h: pos.h,
}))

export const PAPER = {
  w: manifest.paper.w,
  h: manifest.paper.h,
  /** bounds of the fully unfolded paper within each frame canvas */
  box: manifest.paper.box as [number, number, number, number],
  frames: Array.from({ length: 10 }, (_, i) => asset(`paper/unfold-${String(i + 1).padStart(2, '0')}.png`)),
}

export const CURSOR = {
  src: asset('cursor/carrot.png'),
  src2x: asset('cursor/carrot@2x.png'),
  hotspot: manifest.cursor.hotspot as [number, number],
}

const cache = new Map<string, Promise<void>>()

export function preload(src: string): Promise<void> {
  let p = cache.get(src)
  if (!p) {
    p = new Promise<void>((resolve) => {
      const img = new Image()
      img.decoding = 'async'
      img.onload = () => {
        if (img.decode) img.decode().then(resolve, resolve)
        else resolve()
      }
      img.onerror = () => resolve()
      img.src = src
    })
    cache.set(src, p)
  }
  return p
}

export function preloadAll(srcs: string[]): Promise<void> {
  return Promise.all(srcs.map(preload)).then(() => undefined)
}
