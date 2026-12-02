export const CATEGORIES = [
  { id: 'writing', label: 'Writing', blurb: 'Story prompts, poetry, journalling and fictional worlds.' },
  { id: 'build', label: 'Things to Build', blurb: 'Apps, websites, inventions and little side projects.' },
  { id: 'make', label: 'Make Something', blurb: 'Art, photography, music, crafts and experiments.' },
  { id: 'together', label: 'Together', blurb: 'Date nights, friendship and shared experiences.' },
  { id: 'adventures', label: 'Little Adventures', blurb: 'Unusual outings, solo dates and exploring.' },
  { id: 'everyday-magic', label: 'Everyday Magic', blurb: 'Small rituals that make ordinary life interesting.' },
  { id: 'curiosity', label: 'Curiosity', blurb: 'Things to learn simply for the joy of it.' },
  { id: 'what-if', label: 'What If?', blurb: 'Speculative ideas and thought experiments.' },
  { id: 'kindness', label: 'Little Kindnesses', blurb: "Thoughtful ways to brighten someone's day." },
] as const

export type CategoryId = (typeof CATEGORIES)[number]['id']

export const CATEGORY_IDS: CategoryId[] = CATEGORIES.map((c) => c.id)

export function categoryLabel(id: CategoryId): string {
  return CATEGORIES.find((c) => c.id === id)?.label ?? id
}

export function isCategory(value: unknown): value is CategoryId {
  return typeof value === 'string' && (CATEGORY_IDS as string[]).includes(value)
}
