import { sprite, type SpriteInfo } from '../lib/assets'

export type Pose = 'sit' | 'hop' | 'nibble' | 'alert' | 'sleep' | 'burrow'

export type Action =
  | 'sit'
  | 'look'
  | 'twitch'
  | 'sniff'
  | 'groom'
  | 'stretch'
  | 'stand'
  | 'nibble'
  | 'sleep'
  | 'hop'
  | 'run'
  | 'jump'
  | 'peek'
  | 'emerge'
  | 'enter'
  | 'hidden'
  | 'curious'
  | 'caught'

export interface Character {
  id: string
  name: string
  /** used in the accessible label: "Catch the ginger rabbit" */
  description: string
  poses: Partial<Record<Pose, SpriteInfo>> & { sit: SpriteInfo }
  /** artwork pixels per second while hopping */
  speed: number
  /** relative likelihood of each idle action */
  habits: Partial<Record<Action, number>>
  curiosity: number
  shyness: number
  /** characters drawn lying down never really sit up */
  lyingDown?: boolean
  zzz?: boolean
}

const poses = (breed: 'dutch' | 'smoke' | 'cream' | 'ginger' | 'lop' | 'speckled') => ({
  sit: sprite(`rabbits/${breed}/sit.png`),
  hop: sprite(`rabbits/${breed}/hop.png`),
  nibble: sprite(`rabbits/${breed}/nibble.png`),
  sleep: sprite(`rabbits/${breed}/sleep.png`),
  burrow: sprite(`rabbits/${breed}/burrow.png`),
})

export const CHARACTERS: Character[] = [
  {
    id: 'marmalade',
    name: 'Marmalade',
    description: 'ginger rabbit',
    poses: poses('ginger'),
    speed: 150,
    habits: { sit: 3, look: 3, twitch: 2, sniff: 2, groom: 1, stretch: 1, nibble: 4, hop: 6, run: 1, jump: 1, sleep: 1 },
    curiosity: 0.6,
    shyness: 0.2,
  },
  {
    id: 'pebble',
    name: 'Pebble',
    description: 'smoky grey rabbit',
    poses: poses('smoke'),
    speed: 210,
    habits: { sniff: 2, look: 2, sit: 2, nibble: 2, hop: 7, run: 4, jump: 2 },
    curiosity: 0.3,
    shyness: 0.5,
  },
  {
    id: 'domino',
    name: 'Domino',
    description: 'grey and white spotted rabbit',
    poses: poses('dutch'),
    speed: 120,
    habits: { sit: 4, look: 3, twitch: 3, sniff: 3, groom: 2, stretch: 1, nibble: 2, hop: 5, jump: 1, sleep: 1 },
    curiosity: 0.5,
    shyness: 0.3,
  },
  {
    id: 'clover',
    name: 'Clover',
    description: 'cream rabbit',
    poses: poses('cream'),
    speed: 110,
    habits: { sit: 3, nibble: 5, twitch: 3, sniff: 2, look: 2, hop: 4, sleep: 1 },
    curiosity: 0.7,
    shyness: 0.1,
  },
  {
    id: 'biscuit',
    name: 'Biscuit',
    description: 'lop-eared rabbit',
    poses: poses('lop'),
    speed: 90,
    habits: { sit: 5, look: 2, groom: 3, stretch: 2, sniff: 2, nibble: 3, hop: 3, sleep: 3 },
    curiosity: 0.5,
    shyness: 0.15,
  },
  {
    id: 'freckle',
    name: 'Freckle',
    description: 'speckled rabbit',
    poses: poses('speckled'),
    speed: 140,
    habits: { sit: 3, look: 3, sniff: 3, nibble: 3, hop: 5, jump: 2, sleep: 2 },
    curiosity: 0.55,
    shyness: 0.25,
  },
  {
    id: 'inkwell',
    name: 'Inkwell',
    description: 'sleepy smoky grey rabbit',
    poses: poses('smoke'),
    speed: 70,
    habits: { sleep: 6, sit: 2, nibble: 2, stretch: 1, twitch: 1, hop: 2 },
    curiosity: 0.1,
    shyness: 0.05,
  },
  {
    id: 'toffee',
    name: 'Toffee',
    description: 'sandy ginger rabbit',
    poses: poses('ginger'),
    speed: 170,
    habits: { look: 3, sniff: 3, nibble: 3, sit: 2, hop: 6, run: 2, jump: 2 },
    curiosity: 0.4,
    shyness: 0.35,
  },
]

/** Rabbit sizes as they are drawn on the sheet: a sitting ginger rabbit is 340px tall. */
export const SHEET_RABBIT_HEIGHT = 340
