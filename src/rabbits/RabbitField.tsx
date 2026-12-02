import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { CHARACTERS, SHEET_RABBIT_HEIGHT, type Character } from './characters'
import { createRabbit, goHome, setAction, step, type Rabbit, type World } from './brain'
import { depthScale, toArt, toScreen, visibleBurrows, walkable, type Point, type Viewport } from '../meadow/layout'
import { asset } from '../lib/assets'

export interface RabbitFieldHandle {
  /** Let a caught rabbit go: it wanders home and another appears later. */
  release(key: number): void
  /** Catch the rabbit closest to the middle of the screen (keyboard alternative). */
  catchAny(): void
  /** A freshly contributed rabbit pops out of a burrow. */
  welcomeNewRabbit(): void
}

interface Props {
  viewport: Viewport
  reducedMotion: boolean
  paused: boolean
  onCatch(key: number, at: Point, character: Character): void
}

const BASE_HEIGHT = 120 // artwork px for a sitting rabbit at the front of the meadow
const rand = (a: number, b: number) => a + Math.random() * (b - a)

export const RabbitField = forwardRef<RabbitFieldHandle, Props>(function RabbitField(
  { viewport, reducedMotion, paused, onCatch },
  ref,
) {
  const rabbits = useRef<Rabbit[]>([])
  const nodes = useRef(new Map<number, HTMLButtonElement>())
  const [keys, setKeys] = useState<number[]>([])
  const nextKey = useRef(1)
  const pointer = useRef<Point | null>(null)
  const vpRef = useRef(viewport)
  const pausedRef = useRef(paused)
  const reducedRef = useRef(reducedMotion)
  const nextSpawnAt = useRef(0)
  const nextWanderHomeAt = useRef(0)
  const onCatchRef = useRef(onCatch)
  vpRef.current = viewport
  pausedRef.current = paused
  reducedRef.current = reducedMotion
  onCatchRef.current = onCatch

  const world = (): World => ({
    area: walkable(vpRef.current),
    burrows: visibleBurrows(vpRef.current),
    pointer: pointer.current,
    reducedMotion: reducedRef.current,
  })

  const desiredCount = () => {
    const a = walkable(vpRef.current)
    return Math.max(3, Math.min(8, Math.round((a.right - a.left) / 190)))
  }

  const pickCharacter = (): Character => {
    const present = new Set(rabbits.current.map((r) => r.character.id))
    const fresh = CHARACTERS.filter((c) => !present.has(c.id))
    const pool = fresh.length ? fresh : CHARACTERS
    return pool[Math.floor(Math.random() * pool.length)]
  }

  const spawn = useCallback((mode: 'scatter' | 'burrow' | 'edge', now: number, character = pickCharacter()) => {
    const w = world()
    const a = w.area
    let rabbit: Rabbit
    if (mode === 'burrow' && w.burrows.length) {
      const b = w.burrows[Math.floor(Math.random() * w.burrows.length)]
      rabbit = createRabbit(nextKey.current++, character, { x: b.x, y: b.y }, now)
      rabbit.burrow = b
      rabbit.sink = 1
      if (reducedRef.current) setAction(rabbit, 'emerge', now)
      else setAction(rabbit, Math.random() < 0.5 ? 'peek' : 'emerge', now, rand(1400, 2600))
    } else if (mode === 'edge' || (mode === 'burrow' && !w.burrows.length)) {
      const left = Math.random() < 0.5
      const y = rand(a.top + 40, a.bottom)
      rabbit = createRabbit(nextKey.current++, character, { x: left ? a.left - 150 : a.right + 150, y }, now)
      rabbit.target = { x: left ? rand(a.left + 60, a.left + 300) : rand(a.right - 300, a.right - 60), y }
      setAction(rabbit, 'hop', now)
    } else {
      rabbit = createRabbit(nextKey.current++, character, { x: rand(a.left + 30, a.right - 30), y: rand(a.top + 20, a.bottom) }, now)
      if (character.lyingDown) setAction(rabbit, 'sleep', now)
    }
    rabbits.current.push(rabbit)
    setKeys(rabbits.current.map((r) => r.key))
    return rabbit
  }, [])

  // populate the meadow
  useEffect(() => {
    const now = performance.now()
    const n = desiredCount()
    const scattered = Math.max(2, Math.round(n * 0.6))
    for (let i = 0; i < scattered; i++) spawn('scatter', now)
    nextSpawnAt.current = now + 1500
    nextWanderHomeAt.current = now + rand(25000, 40000)
  }, [spawn])

  useImperativeHandle(ref, () => ({
    release(key) {
      const r = rabbits.current.find((x) => x.key === key)
      if (!r) return
      r.reactAfter = performance.now() + 4000
      goHome(r, world(), performance.now())
    },
    catchAny() {
      const vp = vpRef.current
      const centre = toArt(vp, { x: vp.width / 2, y: vp.height / 2 })
      const candidates = rabbits.current.filter((r) => r.sink === 0 && r.action !== 'enter' && r.action !== 'caught')
      candidates.sort((p, q) => Math.hypot(p.x - centre.x, p.y - centre.y) - Math.hypot(q.x - centre.x, q.y - centre.y))
      const r = candidates[0] ?? spawn('scatter', performance.now())
      catchRabbit(r)
    },
    welcomeNewRabbit() {
      const r = spawn('burrow', performance.now() + 600)
      r.reactAfter = performance.now() + 6000
    },
  }))

  const catchRabbit = (r: Rabbit) => {
    if (r.action === 'caught' || r.action === 'hidden') return
    const now = performance.now()
    r.hopDur = 0
    r.sink = 0
    r.target = null
    setAction(r, 'caught', now)
    const vp = vpRef.current
    const s = toScreen(vp, { x: r.x, y: r.y })
    const h = BASE_HEIGHT * depthScale(r.y) * vp.scale
    onCatchRef.current(r.key, { x: s.x, y: s.y - h * 0.6 }, r.character)
  }

  // pointer position in artwork pixels, for curious rabbits
  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') pointer.current = toArt(vpRef.current, { x: e.clientX, y: e.clientY })
    }
    const leave = () => (pointer.current = null)
    window.addEventListener('pointermove', move)
    document.addEventListener('pointerleave', leave)
    return () => {
      window.removeEventListener('pointermove', move)
      document.removeEventListener('pointerleave', leave)
    }
  }, [])

  // the animation loop
  useEffect(() => {
    let raf = 0
    let last = performance.now()
    let pausedFor = 0
    const frame = (t: number) => {
      raf = requestAnimationFrame(frame)
      if (pausedRef.current) {
        pausedFor += t - last
        last = t
        return
      }
      last = t
      const now = t
      const w = world()
      // shift timers so rabbits don't all act at once after a pause
      if (pausedFor > 0) {
        for (const r of rabbits.current) {
          if (r.action !== 'caught') {
            r.until += pausedFor
            r.nextHopAt += pausedFor
            r.hopStart += pausedFor
            r.started += pausedFor
          }
        }
        pausedFor = 0
      }
      let changed = false
      for (const r of rabbits.current) {
        step(r, w, now)
        if (r.gone) changed = true
      }
      if (changed) {
        rabbits.current = rabbits.current.filter((r) => !r.gone)
        setKeys(rabbits.current.map((r) => r.key))
        nextSpawnAt.current = Math.max(nextSpawnAt.current, now + rand(2500, 6000))
      }
      if (now > nextSpawnAt.current && rabbits.current.length < desiredCount()) {
        spawn(Math.random() < 0.75 ? 'burrow' : 'edge', now)
        nextSpawnAt.current = now + rand(3000, 7000)
      }
      if (now > nextWanderHomeAt.current) {
        nextWanderHomeAt.current = now + rand(25000, 45000)
        const idle = rabbits.current.filter((r) => !['caught', 'enter', 'peek', 'emerge'].includes(r.action))
        if (idle.length > 2) goHome(idle[Math.floor(Math.random() * idle.length)], w, now)
      }
      render(now)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [spawn])

  const render = (now: number) => {
    const vp = vpRef.current
    const sizeFactor = vp.width < 640 ? 0.85 : 1
    for (const r of rabbits.current) {
      const el = nodes.current.get(r.key)
      if (!el) continue
      const poseSprite = r.character.poses[r.pose] ?? r.character.poses.sit
      const depth = depthScale(r.y)
      const h = (poseSprite.sheetH / SHEET_RABBIT_HEIGHT) * BASE_HEIGHT * depth * vp.scale * sizeFactor
      const w = (h * poseSprite.w) / poseSprite.h
      const s = toScreen(vp, { x: r.x, y: r.y })
      const sinkPx = r.sink * h
      el.style.transform = `translate3d(${(s.x - w / 2).toFixed(1)}px, ${(s.y - h + sinkPx).toFixed(1)}px, 0)`
      el.style.width = `${w.toFixed(1)}px`
      el.style.height = `${h.toFixed(1)}px`
      el.style.zIndex = String(Math.round(r.y))
      el.style.clipPath = r.sink > 0 ? `inset(-40% -20% ${sinkPx.toFixed(1)}px -20%)` : ''
      el.style.visibility = r.sink >= 1 ? 'hidden' : 'visible'
      el.dataset.action = r.action
      const body = el.firstElementChild as HTMLElement
      const lift = r.lift * vp.scale
      body.style.transform = `translateY(${(-lift).toFixed(1)}px) rotate(${r.tilt.toFixed(1)}deg) scale(${r.facing * (2 - r.squash)}, ${r.squash})`
      const img = body.firstElementChild as HTMLImageElement
      if (img.getAttribute('src') !== poseSprite.src) img.setAttribute('src', poseSprite.src)
      const shadow = el.querySelector<HTMLElement>('.rabbit__shadow')
      if (shadow) {
        shadow.style.opacity = r.sink > 0 ? '0' : String(Math.max(0.15, 0.5 - lift / 160))
        shadow.style.transform = `translateX(-50%) scale(${Math.max(0.6, 1 - lift / 200)})`
      }
    }
    void now
  }

  return (
    <div className="rabbit-field">
      {keys.map((key) => {
        const r = rabbits.current.find((x) => x.key === key)
        if (!r) return null
        return (
          <button
            key={key}
            type="button"
            className="rabbit"
            data-character={r.character.id}
            ref={(el) => {
              if (el) nodes.current.set(key, el)
              else nodes.current.delete(key)
            }}
            aria-label={`Catch ${r.character.name}, the ${r.character.description}`}
            onClick={() => catchRabbit(r)}
          >
            <span className="rabbit__body">
              <img className="rabbit__img" alt="" draggable={false} src={r.character.poses.sit.src} />
            </span>
            <span className="rabbit__shadow" aria-hidden="true" />
            {r.character.zzz && <img className="rabbit__zzz" src={asset('effects/zzz.png')} alt="" aria-hidden="true" />}
          </button>
        )
      })}
    </div>
  )
})
