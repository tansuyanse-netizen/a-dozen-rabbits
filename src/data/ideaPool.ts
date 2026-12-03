import type { CategoryId } from '../lib/categories'
import { load, save } from '../lib/storage'
import { repository } from './repository'
import type { Idea } from './types'

const SEEN_KEY = 'seen-ideas'
const MAX_SEEN = 400
const EMPTY_RETRY_MS = 15000

/**
 * Keeps a shuffled supply of approved ideas for the selected categories. Each
 * rabbit in the meadow claims one idea (so it can think about it) and no two
 * visible rabbits carry the same one. An idea only counts as discovered once
 * its rabbit is caught; ideas a visitor has discovered are skipped until the
 * supply runs dry.
 */
export class IdeaPool {
  private ideas: Idea[] = []
  private categories: CategoryId[] = []
  private loading: Promise<void> | null = null
  private seen: string[] = load<string[]>(SEEN_KEY, [])
  private claimed = new Map<string, Idea>()
  private quietUntil = 0

  setCategories(categories: CategoryId[]) {
    this.categories = [...categories]
    this.ideas = []
    this.quietUntil = 0
    return this.refill()
  }

  private refill(force = false): Promise<void> {
    if (this.loading) return this.loading
    if (!force && Date.now() < this.quietUntil) return Promise.resolve()
    const categories = this.categories
    this.loading = (async () => {
      try {
        const exclude = [...this.seen, ...this.ideas.map((i) => i.id), ...this.claimed.keys()]
        let fresh = await repository.getIdeas({ categories, exclude, limit: 30 })
        if (fresh.length === 0 && this.ideas.length === 0) {
          // everything here has been seen: start again, keeping only the most recent
          this.seen = this.seen.slice(-10)
          save(SEEN_KEY, this.seen)
          fresh = await repository.getIdeas({ categories, exclude: [...this.seen, ...this.claimed.keys()], limit: 30 })
        }
        // nothing new to hand out: wait a while before asking again
        if (fresh.length === 0) this.quietUntil = Date.now() + EMPTY_RETRY_MS
        if (categories === this.categories) this.ideas.push(...fresh.filter((i) => !this.claimed.has(i.id)))
      } catch (err) {
        console.warn('Could not fetch ideas', err)
      } finally {
        this.loading = null
      }
    })()
    return this.loading
  }

  matches(idea: Idea) {
    return this.categories.length === 0 || this.categories.includes(idea.category)
  }

  /** Hands a rabbit the next idea nobody else in the meadow is carrying, or null while the supply refills. */
  claim(): Idea | null {
    const idea = this.ideas.shift() ?? null
    if (idea) this.claimed.set(idea.id, idea)
    if (this.ideas.length < 6) void this.refill()
    return idea
  }

  /** A rabbit left without being caught: its idea goes back to the end of the supply. */
  unclaim(id: string) {
    const idea = this.claimed.get(id)
    this.claimed.delete(id)
    if (idea && !this.seen.includes(id) && this.matches(idea) && !this.ideas.some((i) => i.id === id)) this.ideas.push(idea)
  }

  /** Returns the next idea, fetching more if needed. */
  async take(): Promise<Idea | null> {
    if (this.ideas.length === 0) await this.refill(true)
    const idea = this.ideas.shift() ?? null
    if (idea) this.markSeen(idea.id)
    if (this.ideas.length < 6) void this.refill()
    return idea
  }

  markSeen(id: string) {
    this.claimed.delete(id)
    this.seen = [...this.seen.filter((s) => s !== id), id].slice(-MAX_SEEN)
    save(SEEN_KEY, this.seen)
  }
}
