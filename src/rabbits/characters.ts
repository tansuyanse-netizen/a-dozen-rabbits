import { sprite, type SpriteInfo } from '../lib/assets'

export type Pose = 'sit' | 'hop' | 'nibble' | 'alert' | 'sleep'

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

const ginger = {
  sit: sprite('rabbits/ginger/sit.png'),
  hop: sprite('rabbits/ginger/hop.png'),
  nibble: sprite('rabbits/ginger/nibble.png'),
  alert: sprite('rabbits/ginger/alert.png'),
}

export const CHARACTERS: Character[] = [
  {
    id: 'marmalade',
    name: 'Marmalade',
    description: 'ginger rabbit',
    poses: ginger,
    speed: 150,
    habits: { sit: 3, look: 3, twitch: 2, sniff: 2, groom: 1, stretch: 1, stand: 2, nibble: 4, hop: 6, run: 1, jump: 1 },
    curiosity: 0.6,
    shyness: 0.2,
  },
  {
    id: 'pebble',
    name: 'Pebble',
    description: 'grey rabbit',
    poses: { sit: sprite('rabbits/grey/hop.png'), hop: sprite('rabbits/grey/hop.png') },
    speed: 210,
    habits: { sniff: 2, look: 1, hop: 7, run: 4, jump: 2 },
    curiosity: 0.3,
    shyness: 0.5,
  },
  {
    id: 'domino',
    name: 'Domino',
    description: 'spotted rabbit',
    poses: { sit: sprite('rabbits/spotted/sit.png') },
    speed: 120,
    habits: { sit: 4, look: 3, twitch: 3, sniff: 3, groom: 2, stretch: 1, hop: 5, jump: 1 },
    curiosity: 0.5,
    shyness: 0.3,
  },
  {
    id: 'clover',
    name: 'Clover',
    description: 'white rabbit with a leaf',
    poses: { sit: sprite('rabbits/white/sit-leaf.png') },
    speed: 110,
    habits: { sit: 3, nibble: 5, twitch: 3, sniff: 2, look: 2, hop: 4 },
    curiosity: 0.7,
    shyness: 0.1,
  },
  {
    id: 'biscuit',
    name: 'Biscuit',
    description: 'lop-eared rabbit',
    poses: { sit: sprite('rabbits/lop-eared/sit.png') },
    speed: 90,
    habits: { sit: 5, look: 2, groom: 3, stretch: 2, sniff: 2, hop: 3 },
    curiosity: 0.5,
    shyness: 0.15,
  },
  {
    id: 'inkwell',
    name: 'Inkwell',
    description: 'sleepy black lop-eared rabbit',
    poses: { sit: sprite('rabbits/black/sleep.png'), sleep: sprite('rabbits/black/sleep.png') },
    speed: 45,
    habits: { sleep: 8, stretch: 1, twitch: 1, hop: 1 },
    curiosity: 0.05,
    shyness: 0,
    lyingDown: true,
  },
  {
    id: 'snowdrop',
    name: 'Snowdrop',
    description: 'sleepy white lop-eared rabbit',
    poses: { sit: sprite('rabbits/lop-eared/sleep-white.png'), sleep: sprite('rabbits/lop-eared/sleep-white.png') },
    speed: 45,
    habits: { sleep: 9, twitch: 1, hop: 1 },
    curiosity: 0.05,
    shyness: 0,
    lyingDown: true,
    zzz: true,
  },
  {
    id: 'toffee',
    name: 'Toffee',
    description: 'ginger rabbit',
    poses: ginger,
    speed: 170,
    habits: { look: 3, stand: 3, sniff: 3, nibble: 3, hop: 6, run: 2, jump: 2 },
    curiosity: 0.4,
    shyness: 0.35,
  },
]

/** Rabbit sizes as they are drawn on the sheet: a sitting ginger rabbit is 340px tall. */
export const SHEET_RABBIT_HEIGHT = 340
