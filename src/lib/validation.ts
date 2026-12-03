import { isCategory } from './categories'
import type { NewIdea } from '../data/types'

export const LIMITS = {
  title: { min: 3, max: 80 },
  description: { min: 10, max: 400 },
  teaser: { max: 80 },
  name: { max: 40 },
  minElapsedMs: 3000,
}

const LINKISH = /(https?:\/\/|www\.|\.(com|net|org|io|ru|xyz)\b|@[a-z0-9-]+\.)/i

export type FieldErrors = Partial<Record<'title' | 'description' | 'teaser' | 'name' | 'category', string>>

/** Client-side mirror of the checks in submit_idea(); the database enforces them again. */
export function validateIdea(idea: Pick<NewIdea, 'title' | 'description' | 'contributorName' | 'category'> & { teaser?: string }): FieldErrors {
  const errors: FieldErrors = {}
  const title = idea.title.trim()
  const description = idea.description.trim()
  const name = idea.contributorName.trim()
  const teaser = (idea.teaser ?? '').trim()
  if (!isCategory(idea.category)) errors.category = 'Choose what kind of idea this is.'
  if (title.length < LIMITS.title.min) errors.title = 'Give your rabbit a name of at least 3 characters.'
  else if (title.length > LIMITS.title.max) errors.title = `Titles can be up to ${LIMITS.title.max} characters.`
  if (description.length < LIMITS.description.min) errors.description = 'Tell us a little more (at least 10 characters).'
  else if (description.length > LIMITS.description.max)
    errors.description = `Descriptions can be up to ${LIMITS.description.max} characters.`
  if (teaser.length > LIMITS.teaser.max) errors.teaser = `Thoughts can be up to ${LIMITS.teaser.max} characters.`
  else if (LINKISH.test(teaser)) errors.teaser = "Links and email addresses can't be released into the meadow."
  if (name.length > LIMITS.name.max) errors.name = `Names can be up to ${LIMITS.name.max} characters.`
  if (LINKISH.test(`${title} ${description} ${name}`))
    errors.description = "Links and email addresses can't be released into the meadow."
  return errors
}

export function normaliseTitle(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, '')
}
