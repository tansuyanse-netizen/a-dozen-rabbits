import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { CHARACTERS, SHEET_RABBIT_HEIGHT, type Action, type Character } from './characters'
import { createRabbit, goHome, setAction, step, type Rabbit, type World } from './brain'
import { POPULATION, SPAWN, THOUGHTS, screenClass, type ScreenClass } from './population'
import { depthScale, toArt, toScreen, visibleBurrows, walkable, type Point, type Viewport } from '../meadow/layout'
import { asset } from '../lib/assets'
import { teaserFor } from '../lib/teasers'
import type { Idea } from '../data/types'

export interface RabbitFieldHandle {
  /** Let a caught rabbit go: it wanders home and another appears later. */
  release(key: number): void
  /** Catch the rabbit closest to the middle of the screen (keyboard alternative). */
  catchAny(): void
  /** A freshly contributed rabbit pops out of a burrow (queued if the meadow is full). */
  welcomeNewRabbit(): void
}

/** Where rabbits get the ideas they carry. Each visible rabbit holds a different one. */
export interface IdeaSource {
  claim(): Idea | null
  unclaim(id: string): void
  matches(idea: Idea): boolean
}

interface Props {
  viewport: Viewport
  reducedMotion: boolean
  paused: boolean
  ideas: IdeaSource
  onCatch(key: number, at: Point, character: Character, idea: Idea | null): void
}

interface Thought {
  nextAt: number
  until: number
  showing: boolean
  side: 1 | -1
}

interface Rect {
  left: number
  top: number
  right: number
  bottom: number
}

const BASE_HEIGHT = 120 // artwork px for a sitting rabbit at the front of the meadow
const BUBBLE_ASPECT = 443 / 640
/** where the tip of the trailing circles sits in the bubble artwork (fractions of its size) */
const TAIL = { x: 0.03, y: 0.97 }
/** rabbits only think while they are settled */
const THINKING: Action[] = ['sit', 'look', 'twitch', 'sniff', 'groom', 'stretch', 'stand', 'nibble']
const rand = (a: number, b: number) => a + Math.random() * (b - a)
const randInt = ([a, b]: [number, number]) => Math.floor(rand(a, b + 1))
const overlap = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
const contains = (r: Rect, p: Point, pad: number) => p.x > r.left - pad && p.x < r.right + pad && p.y > r.top - pad && p.y < r.bottom + pad

function controlRects(): Rect[] {
  return Array.from(document.querySelectorAll('.hud .brand, .hud button, .toast.is-visible'), (el) => el.getBoundingClientRect())
}

export const RabbitField = forwardRef<RabbitFieldHandle, Props>(function RabbitField(
  { viewport, reducedMotion, paused, ideas, onCatch },
  ref,
) {
  const rabbits = useRef<Rabbit[]>([])
  const nodes = useRef(new Map<number, HTMLButtonElement>())
  const bubbles = useRef(new Map<number, HTMLDivElement>())
  const ideaOf = useRef(new Map<number, Idea>())
  const thoughts = useRef(new Map<number, Thought>())
  const boxes = useRef(new Map<number, Rect & { headX: number; headY: number }>())
  const [keys, setKeys] = useState<number[]>([])
  const [, setVersion] = useState(0)
  const nextKey = useRef(1)
  const pointer = useRef<Point | null>(null)
  const pointerScreen = useRef<Point | null>(null)
  const vpRef = useRef(viewport)
  const pausedRef = useRef(paused)
  const reducedRef = useRef(reducedMotion)
  const ideasRef = useRef(ideas)
  const onCatchRef = useRef(onCatch)
  const timers = useRef({ spawn: 0, wander: 0, trim: 0, assign: 0, lastThought: -1e9 })
  const population = useRef<{ cls: ScreenClass; target: number } | null>(null)
  const welcomes = useRef(0)
  vpRef.current = viewport
  pausedRef.current = paused
  reducedRef.current = reducedMotion
  ideasRef.current = ideas
  onCatchRef.current = onCatch

  const world = (): World => ({
    area: walkable(vpRef.current),
    burrows: visibleBurrows(vpRef.current),
    pointer: pointer.current,
    reducedMotion: reducedRef.current,
  })

  const limits = () => {
    const cls = screenClass(vpRef.current.width)
    if (population.current?.cls !== cls) population.current = { cls, target: randInt(POPULATION[cls].target) }
    return { cls, target: population.current.target, max: POPULATION[cls].max }
  }

  const pickCharacter = (): Character => {
    const present = new Set(rabbits.current.map((r) => r.character.id))
    const fresh = CHARACTERS.filter((c) => !present.has(c.id))
    const pool = fresh.length ? fresh : CHARACTERS
    return pool[Math.floor(Math.random() * pool.length)]
  }

  /** Is this artwork point somewhere a rabbit can appear without popping up under the cursor or a control? */
  const clearSpot = (p: Point, obstacles: Rect[]) => {
    const s = toScreen(vpRef.current, p)
    const pad = SPAWN.clearance
    if (pointerScreen.current && Math.hypot(s.x - pointerScreen.current.x, s.y - pointerScreen.current.y) < pad * 1.5) return false
    return !obstacles.some((r) => contains(r, { x: s.x, y: s.y - 40 }, pad / 2))
  }

  const scheduleFirstThought = (now: number) => {
    let at = now + rand(...THOUGHTS.firstAfter)
    const others = [...thoughts.current.values()].map((t) => t.nextAt)
    for (let i = 0; i < 12 && others.some((o) => Math.abs(o - at) < THOUGHTS.stagger); i++) at += THOUGHTS.stagger
    return { nextAt: at, until: 0, showing: false, side: 1 as const }
  }

  const spawn = useCallback((mode: 'scatter' | 'burrow' | 'edge', now: number, idea: Idea | null) => {
    const w = world()
    const a = w.area
    const obstacles = controlRects()
    const character = pickCharacter()
    const key = nextKey.current++
    let rabbit: Rabbit | null = null
    const burrows =
      mode === 'burrow'
        ? w.burrows.filter((b) => clearSpot(b, obstacles) && !rabbits.current.some((r) => Math.hypot(r.x - b.x, r.y - b.y) < 70))
        : []
    if (burrows.length) {
      const crowd = (b: Point) => rabbits.current.filter((r) => Math.hypot(r.x - b.x, r.y - b.y) < 260).length
      const least = Math.min(...burrows.map(crowd))
      const quiet = burrows.filter((b) => crowd(b) === least)
      const b = quiet[Math.floor(Math.random() * quiet.length)]
      rabbit = createRabbit(key, character, { x: b.x, y: b.y }, now)
      rabbit.burrow = b
      rabbit.sink = 1
      if (reducedRef.current) setAction(rabbit, 'emerge', now)
      else setAction(rabbit, Math.random() < 0.5 ? 'peek' : 'emerge', now, rand(1400, 2600))
    } else if (mode !== 'scatter') {
      for (let i = 0; i < 10 && !rabbit; i++) {
        const left = Math.random() < 0.5
        const y = rand(a.top + 40, a.bottom)
        const target = { x: left ? rand(a.left + 60, a.left + 300) : rand(a.right - 300, a.right - 60), y }
        if (i < 9 && !clearSpot(target, obstacles)) continue
        rabbit = createRabbit(key, character, { x: left ? a.left - 150 : a.right + 150, y }, now)
        rabbit.target = target
        setAction(rabbit, 'hop', now)
      }
    }
    if (!rabbit) {
      rabbit = createRabbit(key, character, { x: rand(a.left + 30, a.right - 30), y: rand(a.top + 20, a.bottom) }, now)
    }
    rabbits.current.push(rabbit)
    if (idea) ideaOf.current.set(key, idea)
    thoughts.current.set(key, scheduleFirstThought(now))
    setKeys(rabbits.current.map((r) => r.key))
    return rabbit
  }, [])

  const hideThought = (key: number, now: number, instant = false) => {
    const t = thoughts.current.get(key)
    const el = bubbles.current.get(key)
    if (el) {
      el.classList.toggle('is-instant', instant)
      el.classList.remove('is-visible')
    }
    if (!t || !t.showing) return
    t.showing = false
    t.nextAt = now + THOUGHTS.cooldown + rand(0, THOUGHTS.cooldownJitter)
  }

  const dropIdea = (key: number) => {
    const idea = ideaOf.current.get(key)
    if (!idea) return
    ideaOf.current.delete(key)
    ideasRef.current.unclaim(idea.id)
  }

  useImperativeHandle(ref, () => ({
    release(key) {
      const r = rabbits.current.find((x) => x.key === key)
      // its idea has been discovered, so it no longer carries one
      ideaOf.current.delete(key)
      setVersion((v) => v + 1)
      if (!r) return
      r.reactAfter = performance.now() + 4000
      goHome(r, world(), performance.now())
    },
    catchAny() {
      const vp = vpRef.current
      const centre = toArt(vp, { x: vp.width / 2, y: vp.height / 2 })
      const candidates = rabbits.current.filter((r) => r.sink === 0 && r.action !== 'enter' && r.action !== 'caught')
      candidates.sort(
        (p, q) =>
          Number(ideaOf.current.has(q.key)) - Number(ideaOf.current.has(p.key)) ||
          Math.hypot(p.x - centre.x, p.y - centre.y) - Math.hypot(q.x - centre.x, q.y - centre.y),
      )
      let r: Rabbit | undefined = candidates[0]
      if (!r && rabbits.current.length < limits().max) r = spawn('scatter', performance.now(), ideasRef.current.claim())
      r ??= rabbits.current.find((x) => x.action !== 'caught')
      if (r) catchRabbit(r)
    },
    welcomeNewRabbit() {
      welcomes.current++
      timers.current.spawn = Math.min(timers.current.spawn, performance.now() + 600)
    },
  }))

  const catchRabbit = (r: Rabbit) => {
    if (r.action === 'caught' || r.action === 'hidden') return
    const now = performance.now()
    // the thought pops before the paper starts to unfold
    hideThought(r.key, now, true)
    r.hopDur = 0
    r.sink = 0
    r.target = null
    setAction(r, 'caught', now)
    const vp = vpRef.current
    const s = toScreen(vp, { x: r.x, y: r.y })
    const h = BASE_HEIGHT * depthScale(r.y) * vp.scale
    onCatchRef.current(r.key, { x: s.x, y: s.y - h * 0.6 }, r.character, ideaOf.current.get(r.key) ?? null)
  }

  // pointer position, for curious rabbits and to keep arrivals out from under it
  useEffect(() => {
    const move = (e: PointerEvent) => {
      pointerScreen.current = { x: e.clientX, y: e.clientY }
      if (e.pointerType === 'mouse') pointer.current = toArt(vpRef.current, { x: e.clientX, y: e.clientY })
    }
    const leave = () => {
      pointer.current = null
      pointerScreen.current = null
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerdown', move)
    document.addEventListener('pointerleave', leave)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerdown', move)
      document.removeEventListener('pointerleave', leave)
    }
  }, [])

  const canThink = (r: Rabbit) => THINKING.includes(r.action) && r.sink === 0 && r.hopDur === 0 && !r.leaving

  const bubbleSize = () => {
    const vp = vpRef.current
    const w = Math.round(Math.min(220, Math.max(150, vp.width * 0.17)))
    return { w, h: Math.round(w * BUBBLE_ASPECT) }
  }

  /** Bubble rectangle for a rabbit on one side, nudged inside the screen. */
  const placeBubble = (key: number, side: 1 | -1) => {
    const box = boxes.current.get(key)
    if (!box) return null
    const vp = vpRef.current
    const { w, h } = bubbleSize()
    const tailX = side === 1 ? TAIL.x * w : (1 - TAIL.x) * w
    let left = box.headX - tailX
    let top = box.headY - TAIL.y * h
    const ideal = { left, top }
    left = Math.min(Math.max(8, left), vp.width - w - 8)
    top = Math.min(Math.max(8, top), vp.height - h - 8)
    const shift = Math.hypot(left - ideal.left, top - ideal.top)
    return { left, top, right: left + w, bottom: top + h, w, h, shift }
  }

  const scoreBubble = (key: number, rect: Rect & { shift: number; w: number; h: number }, controls: Rect[]) => {
    let score = rect.shift * rect.h
    for (const c of controls) score += overlap(rect, c) * 4
    for (const [other, t] of thoughts.current) {
      if (other === key || !t.showing) continue
      const o = placeBubble(other, t.side)
      if (o) score += overlap(rect, o) * 4
    }
    for (const [other, b] of boxes.current) score += overlap(rect, b) * (other === key ? 2 : 1)
    return score
  }

  const updateThoughts = (now: number, cls: ScreenClass) => {
    let showing = 0
    for (const r of rabbits.current) {
      const t = thoughts.current.get(r.key)
      if (!t?.showing) continue
      if (now >= t.until || !canThink(r) || !ideaOf.current.has(r.key)) hideThought(r.key, now)
      else showing++
    }
    if (showing >= THOUGHTS.max[cls] || now - timers.current.lastThought < THOUGHTS.stagger) return
    let controls: Rect[] | null = null
    for (const r of rabbits.current) {
      const t = thoughts.current.get(r.key)
      if (!t || t.showing || now < t.nextAt || !canThink(r) || !ideaOf.current.has(r.key)) continue
      controls ??= controlRects()
      const sides: (1 | -1)[] = r.facing === 1 ? [1, -1] : [-1, 1]
      let best: { side: 1 | -1; score: number; area: number } | null = null
      for (const side of sides) {
        const rect = placeBubble(r.key, side)
        if (!rect) continue
        const score = scoreBubble(r.key, rect, controls)
        if (!best || score < best.score) best = { side, score, area: rect.w * rect.h }
      }
      if (!best || best.score > best.area * 0.35) {
        t.nextAt = now + 2500 // too crowded here just now
        continue
      }
      t.side = best.side
      t.showing = true
      t.until = now + rand(...THOUGHTS.visible)
      timers.current.lastThought = now
      const el = bubbles.current.get(r.key)
      if (el) {
        el.classList.remove('is-instant')
        el.dataset.side = best.side === 1 ? 'right' : 'left'
        el.classList.add('is-visible')
      }
      return
    }
  }

  // the animation loop
  useEffect(() => {
    let raf = 0
    let last = performance.now()
    let pausedFor = 0
    const now0 = performance.now()
    timers.current.spawn = now0 + rand(...SPAWN.first)
    timers.current.wander = now0 + rand(...SPAWN.wander)
    const frame = (t: number) => {
      raf = requestAnimationFrame(frame)
      const dt = t - last
      last = t
      if (pausedRef.current) {
        pausedFor += dt
        for (const [key, th] of thoughts.current) if (th.showing) hideThought(key, t, true)
        return
      }
      // a long gap means the tab was hidden: carry on where we left off instead of catching up
      if (dt > 250) pausedFor += dt - 16
      const now = t
      const w = world()
      if (pausedFor > 0) {
        for (const r of rabbits.current) {
          if (r.action !== 'caught') {
            r.until += pausedFor
            r.nextHopAt += pausedFor
            r.hopStart += pausedFor
            r.started += pausedFor
          }
        }
        for (const th of thoughts.current.values()) {
          th.nextAt += pausedFor
          th.until += pausedFor
        }
        timers.current.spawn += pausedFor
        timers.current.wander += pausedFor
        timers.current.lastThought += pausedFor
        pausedFor = 0
      }
      let changed = false
      for (const r of rabbits.current) {
        step(r, w, now)
        if (r.gone) changed = true
      }
      if (changed) {
        for (const r of rabbits.current) {
          if (!r.gone) continue
          dropIdea(r.key)
          thoughts.current.delete(r.key)
          boxes.current.delete(r.key)
        }
        rabbits.current = rabbits.current.filter((r) => !r.gone)
        setKeys(rabbits.current.map((r) => r.key))
        timers.current.spawn = Math.max(timers.current.spawn, now + rand(...SPAWN.replace))
      }

      const { cls, target, max } = limits()
      const count = rabbits.current.length // arriving and leaving rabbits count until they are gone
      if (now > timers.current.spawn) {
        if (count < max && (welcomes.current > 0 || count < target)) {
          const idea = ideasRef.current.claim()
          if (idea) {
            const welcome = welcomes.current > 0
            if (welcome) welcomes.current--
            const r = spawn(welcome || Math.random() < 0.7 ? 'burrow' : 'edge', now, idea)
            if (welcome) r.reactAfter = now + 6000
            timers.current.spawn = now + rand(...SPAWN.gap)
          } else timers.current.spawn = now + 800 // ideas still on their way
        } else timers.current.spawn = now + 1000
      }
      // the screen got smaller: extra rabbits head home one at a time
      const staying = rabbits.current.filter((r) => !r.leaving && r.action !== 'caught')
      if (staying.length > max && now > timers.current.trim) {
        timers.current.trim = now + 900
        const r = staying.find((x) => !thoughts.current.get(x.key)?.showing) ?? staying[0]
        hideThought(r.key, now)
        goHome(r, w, now)
      }
      // now and then an uncaught rabbit wanders off and someone new arrives
      if (now > timers.current.wander) {
        timers.current.wander = now + rand(...SPAWN.wander)
        const idle = staying.filter((r) => THINKING.includes(r.action) && !thoughts.current.get(r.key)?.showing)
        if (count >= target && idle.length) goHome(idle[Math.floor(Math.random() * idle.length)], w, now)
      }
      // give rabbits ideas that fit the chosen kinds; nobody shares one
      if (now > timers.current.assign) {
        timers.current.assign = now + 500
        let reassigned = false
        const active = rabbits.current.filter((r) => r.action !== 'caught' && !r.leaving)
        for (const r of active) {
          const idea = ideaOf.current.get(r.key)
          if (!idea || ideasRef.current.matches(idea)) continue
          hideThought(r.key, now)
          dropIdea(r.key)
          reassigned = true
        }
        for (const r of active) {
          if (ideaOf.current.has(r.key)) continue
          const fresh = ideasRef.current.claim()
          if (!fresh) break
          ideaOf.current.set(r.key, fresh)
          reassigned = true
        }
        if (reassigned) setVersion((v) => v + 1)
      }
      render()
      updateThoughts(now, cls)
      renderThoughts()
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [spawn])

  const render = () => {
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
      const diving = r.pose === 'burrow'
      const sinkPx = diving ? 0 : r.sink * h
      const top = s.y - h + sinkPx + (diving ? h * 0.12 : 0)
      el.style.transform = `translate3d(${(s.x - w / 2).toFixed(1)}px, ${top.toFixed(1)}px, 0)`
      el.style.width = `${w.toFixed(1)}px`
      el.style.height = `${h.toFixed(1)}px`
      el.style.zIndex = String(Math.round(r.y))
      el.style.clipPath = !diving && r.sink > 0 ? `inset(-40% -20% ${sinkPx.toFixed(1)}px -20%)` : ''
      el.style.visibility = r.sink >= 1 ? 'hidden' : 'visible'
      el.style.opacity = diving ? String(Math.min(1, Math.max(0, (1 - r.sink) / 0.4))) : ''
      el.dataset.action = r.action
      const body = el.firstElementChild as HTMLElement
      const lift = r.lift * vp.scale
      body.style.transform = `translateY(${(-lift).toFixed(1)}px) rotate(${r.tilt.toFixed(1)}deg) scale(${r.facing * (2 - r.squash)}, ${r.squash})`
      const img = body.firstElementChild as HTMLImageElement
      if (img.getAttribute('src') !== poseSprite.src) img.setAttribute('src', poseSprite.src)
      const shadow = el.querySelector<HTMLElement>('.rabbit__shadow')
      if (shadow) {
        shadow.style.opacity = r.sink > 0 || diving ? '0' : String(Math.max(0.15, 0.5 - lift / 160))
        shadow.style.transform = `translateX(-50%) scale(${Math.max(0.6, 1 - lift / 200)})`
      }
      // the rabbit's head, where its thoughts come from (sprites face right before flipping)
      const visible = r.sink < 1
      if (visible) {
        boxes.current.set(r.key, {
          left: s.x - w / 2,
          right: s.x + w / 2,
          top: top - lift,
          bottom: top + h - lift,
          headX: s.x + r.facing * w * 0.18,
          headY: top - lift + h * 0.12,
        })
      } else boxes.current.delete(r.key)
    }
  }

  const renderThoughts = () => {
    for (const [key, el] of bubbles.current) {
      const t = thoughts.current.get(key)
      if (!t || !el.classList.contains('is-visible')) continue
      const rect = placeBubble(key, t.side)
      if (!rect) continue
      el.style.transform = `translate3d(${rect.left.toFixed(1)}px, ${rect.top.toFixed(1)}px, 0)`
      el.style.width = `${rect.w}px`
      el.style.height = `${rect.h}px`
    }
  }

  return (
    <div className="rabbit-field">
      {keys.map((key) => {
        const r = rabbits.current.find((x) => x.key === key)
        if (!r) return null
        const idea = ideaOf.current.get(key)
        const thought = idea ? teaserFor(idea) : null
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
            aria-label={`Catch ${r.character.name}, the ${r.character.description}${thought ? `. It's thinking: ${thought}` : ''}`}
            onClick={() => catchRabbit(r)}
          >
            <span className="rabbit__body">
              <img className="rabbit__img" alt="" draggable={false} src={r.character.poses.sit.src} />
            </span>
            <span className="rabbit__shadow" aria-hidden="true" />
            <img className="rabbit__zzz" src={asset('effects/zzz.png')} alt="" aria-hidden="true" />
          </button>
        )
      })}
      <div className="thoughts" aria-hidden="true">
        {keys.map((key) => {
          const idea = ideaOf.current.get(key)
          if (!idea) return null
          const text = teaserFor(idea)
          return (
            <div
              key={`${key}-${idea.id}`}
              className={`thought ${text.length > 44 ? 'thought--long' : ''}`}
              data-idea={idea.id}
              ref={(el) => {
                if (el) bubbles.current.set(key, el)
                else bubbles.current.delete(key)
              }}
            >
              <div className="thought__float">
                <img className="thought__art" src={asset('effects/thought-bubble.png')} alt="" draggable={false} />
                <p className="thought__text">{text}</p>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
})
