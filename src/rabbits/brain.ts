import type { Burrow, Point } from '../meadow/layout'
import { depthScale } from '../meadow/layout'
import type { Action, Character, Pose } from './characters'

/**
 * One rabbit's behaviour: a small state machine of actions. Each action has a
 * randomised duration; when it ends the rabbit picks its next action from its
 * character's habits, unless something (the carrot, a burrow) interrupts.
 */
export interface Rabbit {
  key: number
  character: Character
  x: number
  y: number
  facing: 1 | -1
  action: Action
  started: number
  until: number
  target: Point | null
  burrow: Burrow | null
  leaving: boolean
  // hop in progress
  hopFrom: Point
  hopTo: Point
  hopStart: number
  hopDur: number
  hopHeight: number
  nextHopAt: number
  landedAt: number
  // render state, recomputed every frame
  pose: Pose
  lift: number
  squash: number
  tilt: number
  /** 0 = fully above ground, 1 = hidden inside the burrow */
  sink: number
  phase: number
  reactAfter: number
  turned: boolean
  gone: boolean
}

export interface World {
  area: { left: number; right: number; top: number; bottom: number }
  burrows: Burrow[]
  pointer: Point | null
  reducedMotion: boolean
}

const rand = (a: number, b: number) => a + Math.random() * (b - a)
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const MOVING: Action[] = ['hop', 'run', 'curious', 'enter']

export const DURATIONS: Partial<Record<Action, [number, number]>> = {
  sit: [1500, 4000],
  look: [1200, 2600],
  twitch: [700, 1400],
  sniff: [900, 2000],
  groom: [1500, 3000],
  stretch: [1100, 1700],
  stand: [1400, 3000],
  nibble: [2000, 5000],
  sleep: [7000, 16000],
  jump: [650, 650],
  caught: [1e9, 1e9],
}

function pickWeighted(habits: Partial<Record<Action, number>>): Action {
  const entries = Object.entries(habits) as [Action, number][]
  const total = entries.reduce((s, [, w]) => s + w, 0)
  let r = Math.random() * total
  for (const [a, w] of entries) {
    r -= w
    if (r <= 0) return a
  }
  return 'sit'
}

export function createRabbit(key: number, character: Character, at: Point, now: number): Rabbit {
  return {
    key,
    character,
    x: at.x,
    y: at.y,
    facing: Math.random() < 0.5 ? 1 : -1,
    action: 'sit',
    started: now,
    until: now + rand(400, 2500),
    target: null,
    burrow: null,
    leaving: false,
    hopFrom: at,
    hopTo: at,
    hopStart: 0,
    hopDur: 0,
    hopHeight: 0,
    nextHopAt: 0,
    landedAt: -1e9,
    pose: 'sit',
    lift: 0,
    squash: 1,
    tilt: 0,
    sink: 0,
    phase: Math.random() * 1000,
    reactAfter: now + 2000,
    turned: false,
    gone: false,
  }
}

export function setAction(r: Rabbit, action: Action, now: number, duration?: number) {
  r.action = action
  r.started = now
  const range = DURATIONS[action]
  r.until = now + (duration ?? (range ? rand(range[0], range[1]) : 1e9))
  r.nextHopAt = now
  r.turned = false
}

function randomTarget(r: Rabbit, w: World, min = 110, max = 380): Point {
  for (let i = 0; i < 8; i++) {
    const angle = Math.random() * Math.PI * 2
    const d = rand(min, max)
    const p = { x: r.x + Math.cos(angle) * d, y: r.y + Math.sin(angle) * d * 0.55 }
    if (p.x > w.area.left && p.x < w.area.right && p.y > w.area.top && p.y < w.area.bottom) return p
  }
  return {
    x: clamp(r.x + rand(-200, 200), w.area.left, w.area.right),
    y: clamp(r.y + rand(-80, 80), w.area.top, w.area.bottom),
  }
}

export function nearestBurrow(r: Rabbit, w: World): Burrow | null {
  let best: Burrow | null = null
  let bestD = Infinity
  for (const b of w.burrows) {
    const d = Math.hypot(b.x - r.x, b.y - r.y)
    if (d < bestD) {
      bestD = d
      best = b
    }
  }
  return best
}

/** Send the rabbit home: into the nearest burrow, or off the edge of the screen. */
export function goHome(r: Rabbit, w: World, now: number) {
  r.leaving = true
  const b = nearestBurrow(r, w)
  if (b) {
    r.burrow = b
    r.target = { x: b.x, y: b.y }
  } else {
    r.burrow = null
    const left = r.x - w.area.left < w.area.right - r.x
    r.target = { x: left ? w.area.left - 260 : w.area.right + 260, y: r.y }
  }
  setAction(r, 'enter', now)
}

function chooseNext(r: Rabbit, w: World, now: number) {
  if (r.leaving) return goHome(r, w, now)
  let next = pickWeighted(r.character.habits)
  if (next === r.action && Math.random() < 0.6) next = pickWeighted(r.character.habits)
  if (w.reducedMotion && (next === 'run' || next === 'jump')) next = 'hop'
  if (next === 'hop' || next === 'run') {
    const lazy = r.character.lyingDown
    r.target = randomTarget(r, w, lazy ? 40 : 110, lazy ? 120 : next === 'run' ? 520 : 360)
  }
  setAction(r, next, now)
}

function reactToCarrot(r: Rabbit, w: World, now: number) {
  if (!w.pointer || now < r.reactAfter) return
  if (['sleep', 'caught', 'enter', 'peek', 'emerge', 'hidden', 'jump', 'curious'].includes(r.action)) return
  if (r.sink > 0) return
  const dx = w.pointer.x - r.x
  const dy = w.pointer.y - (r.y - 40 * depthScale(r.y))
  const d = Math.hypot(dx, dy)
  if (d > 190 * depthScale(r.y)) return
  r.reactAfter = now + rand(4000, 8000)
  const roll = Math.random()
  if (roll < r.character.shyness) {
    const away = { x: r.x - (dx / (d || 1)) * 260, y: r.y - (dy / (d || 1)) * 110 }
    r.target = { x: clamp(away.x, w.area.left, w.area.right), y: clamp(away.y, w.area.top, w.area.bottom) }
    setAction(r, w.reducedMotion ? 'hop' : 'run', now)
  } else if (roll < r.character.shyness + r.character.curiosity && d > 80) {
    const stop = (d - 70) / d
    r.target = {
      x: clamp(r.x + dx * stop, w.area.left, w.area.right),
      y: clamp(r.y + (w.pointer.y - r.y) * stop * 0.6, w.area.top, w.area.bottom),
    }
    setAction(r, 'curious', now)
  } else {
    r.facing = dx >= 0 ? 1 : -1
    setAction(r, r.character.poses.alert ? 'stand' : 'look', now, rand(1200, 2200))
  }
}

function moveTowardsTarget(r: Rabbit, w: World, now: number): boolean {
  const t = r.target
  if (!t) return true
  const depth = depthScale(r.y)
  if (r.hopDur > 0 && now < r.hopStart + r.hopDur) {
    const u = (now - r.hopStart) / r.hopDur
    r.x = r.hopFrom.x + (r.hopTo.x - r.hopFrom.x) * u
    r.y = r.hopFrom.y + (r.hopTo.y - r.hopFrom.y) * u
    r.lift = Math.sin(Math.PI * u) * r.hopHeight
    r.tilt = r.character.poses.hop ? 0 : (u < 0.5 ? -7 : 5) * r.facing
    r.pose = r.character.poses.hop && u > 0.08 && u < 0.92 ? 'hop' : r.character.lyingDown ? 'sleep' : 'sit'
    r.squash = r.character.poses.hop ? 1 : 1 + 0.06 * Math.sin(Math.PI * u)
    return false
  }
  if (r.hopDur > 0) {
    r.x = r.hopTo.x
    r.y = r.hopTo.y
    r.hopDur = 0
    r.landedAt = now
    r.lift = 0
    r.tilt = 0
  }
  const dx = t.x - r.x
  const dy = t.y - r.y
  const dist = Math.hypot(dx, dy)
  if (dist < 4) return true
  if (now < r.nextHopAt) return false
  const running = r.action === 'run' || (r.action === 'enter' && r.character.speed > 150)
  const lazy = r.character.lyingDown
  const stride = (lazy ? 14 : running ? 78 : 50) * depth
  const step = Math.min(dist, stride)
  r.facing = dx >= 0 ? 1 : -1
  r.hopFrom = { x: r.x, y: r.y }
  r.hopTo = { x: r.x + (dx / dist) * step, y: r.y + (dy / dist) * step }
  r.hopStart = now
  r.hopDur = (step / r.character.speed) * 1000 * (running ? 0.6 : 1)
  r.hopDur = clamp(r.hopDur, lazy ? 300 : 200, lazy ? 700 : 480)
  r.hopHeight = w.reducedMotion || lazy ? 0 : (running ? 16 : 22) * depth * (0.8 + Math.random() * 0.4)
  r.nextHopAt = now + r.hopDur + (lazy ? rand(300, 900) : running ? rand(20, 80) : rand(60, 260))
  return false
}

export function step(r: Rabbit, w: World, now: number) {
  r.squash = 1
  r.tilt = 0
  r.lift = 0
  r.pose = r.character.lyingDown ? 'sleep' : 'sit'
  if (r.character.lyingDown && !r.character.poses.sleep) r.pose = 'sit'
  const sinceLanding = now - r.landedAt
  if (sinceLanding < 140 && !w.reducedMotion) r.squash = 1 - 0.07 * Math.sin((Math.PI * sinceLanding) / 140)

  reactToCarrot(r, w, now)

  switch (r.action) {
    case 'hop':
    case 'run':
    case 'curious': {
      if (moveTowardsTarget(r, w, now)) {
        if (r.action === 'curious') {
          if (w.pointer) r.facing = w.pointer.x >= r.x ? 1 : -1
          setAction(r, r.character.poses.alert ? 'stand' : 'sniff', now, rand(1500, 2500))
        } else chooseNext(r, w, now)
      }
      break
    }
    case 'enter': {
      if (r.sink > 0 || moveTowardsTarget(r, w, now)) {
        if (!r.burrow) {
          r.gone = true
          setAction(r, 'hidden', now)
          break
        }
        // with a burrow pose the rabbit dives in head first and fades, otherwise it sinks out of sight
        const diving = !!r.character.poses.burrow && !w.reducedMotion
        if (diving) r.pose = 'burrow'
        r.sink = Math.min(1, r.sink + (diving ? 1 / 50 : 1 / 30))
        if (r.sink >= 1) {
          r.gone = true
          setAction(r, 'hidden', now)
        }
      }
      break
    }
    case 'emerge': {
      r.sink = Math.max(0, 1 - (now - r.started) / 700)
      if (r.sink <= 0) {
        r.target = { x: clamp(r.x + rand(-160, 160), w.area.left, w.area.right), y: clamp(r.y + rand(50, 140), w.area.top, w.area.bottom) }
        setAction(r, 'hop', now)
      }
      break
    }
    case 'peek': {
      const t = now - r.started
      const hold = r.until - r.started
      if (t < 500) r.sink = 1 - 0.45 * (t / 500)
      else if (t < hold) {
        r.sink = 0.55
        if (Math.floor(t / 900) % 2 === 1) r.facing = -1
        else r.facing = 1
      } else {
        setAction(r, 'emerge', now - 700 * 0.55)
      }
      break
    }
    case 'jump': {
      const u = (now - r.started) / 650
      r.lift = Math.sin(Math.PI * Math.min(1, u)) * 58 * depthScale(r.y)
      r.tilt = Math.sin(Math.PI * 2 * u) * 10 * r.facing
      if (r.character.poses.hop && u > 0.12 && u < 0.88) r.pose = 'hop'
      if (u > 0.5 && u < 0.52 && Math.random() < 0.5) r.facing = r.facing === 1 ? -1 : 1
      if (now >= r.until) chooseNext(r, w, now)
      break
    }
    case 'caught': {
      const t = now - r.started
      if (t < 300 && !w.reducedMotion) r.lift = Math.sin((Math.PI * t) / 300) * 12 * depthScale(r.y)
      if (r.character.poses.alert) r.pose = 'alert'
      break
    }
    case 'hidden':
      r.sink = 1
      break
    default: {
      if (r.action === 'nibble' && r.character.poses.nibble) r.pose = 'nibble'
      if (r.action === 'stand' && r.character.poses.alert) r.pose = 'alert'
      if (r.action === 'sleep' && r.character.poses.sleep) r.pose = 'sleep'
      if (r.action === 'look' && !r.turned && now - r.started > (r.until - r.started) / 2) {
        r.turned = true
        r.facing = r.facing === 1 ? -1 : 1
      }
      if (now >= r.until) chooseNext(r, w, now)
    }
  }
  if (!MOVING.includes(r.action) && r.hopDur > 0 && now >= r.hopStart + r.hopDur) r.hopDur = 0
}
