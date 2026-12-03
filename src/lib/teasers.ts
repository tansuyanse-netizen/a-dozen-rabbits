import type { CategoryId } from './categories'
import type { Idea } from '../data/types'

/** Thoughts for rabbits whose idea came without one. Picked per idea, so a rabbit always thinks the same thing. */
export const FALLBACK_TEASERS: Record<CategoryId, string[]> = {
  writing: ['I have a story, and it has a twist.', 'Somebody should write this down.', 'A plot is forming. Stand back.'],
  build: ['I have a harebrained scheme.', 'This needs a small prototype.', 'Could I make this in a weekend?'],
  make: ['This might get a bit messy.', 'My paws are itching to make something.', 'Glue, ambition and a free afternoon.'],
  together: ['This is better with friends.', 'Bring someone. Bring snacks.', 'Could be a terrible first date. Or great.'],
  adventures: ['An excellent excuse to leave the house.', 'Pack light. Ask no questions.', 'Somewhere out there is a good story.'],
  'everyday-magic': ['Tuesday could be more interesting.', 'A tiny ritual with big energy.', "I've been overthinking breakfast."],
  curiosity: ['Down the rabbit hole we go.', "I've always wondered about this.", 'Small question. Surprisingly deep burrow.'],
  'what-if': ['What if the moon had a diary?', 'Just a little thought experiment.', 'Hear me out. This is strange.'],
  kindness: ['Someone needs this today.', 'A small kindness, slightly sneaky.', 'This could make someone smile.'],
}

export function teaserFor(idea: Pick<Idea, 'id' | 'teaser' | 'category'>): string {
  if (idea.teaser?.trim()) return idea.teaser.trim()
  const options = FALLBACK_TEASERS[idea.category] ?? FALLBACK_TEASERS.curiosity
  let h = 0
  for (const ch of idea.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return options[h % options.length]
}
