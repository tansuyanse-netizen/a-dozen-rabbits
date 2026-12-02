import type { CategoryId } from '../lib/categories'
import { load, save } from '../lib/storage'
import { repository } from './repository'
import type { Idea } from './types'

const SEEN_KEY = 'seen-ideas'
const MAX_SEEN = 400

/**
 * Keeps a shuffled supply of approved ideas for the selected categories so a
 * caught rabbit can reveal its idea instantly. Ideas a visitor has already
 * discovered are skipped until the supply runs dry.
 */
export class IdeaPool {
  private ideas: Idea[] = []
  private categories: CategoryId[] = []
  private loading: Promise<void> | null = null
  private seen: string[] = load<string[]>(SEEN_KEY, [])

  setCategories(categories: CategoryId[]) {
    this.categories = [...categories]
    this.ideas = []
    return this.refill()
  }

  private refill(): Promise<void> {
    if (this.loading) return this.loading
    const categories = this.categories
    this.loading = (async () => {
      try {
        const exclude = [...this.seen, ...this.ideas.map((i) => i.id)]
        let fresh = await repository.getIdeas({ categories, exclude, limit: 30 })
        if (fresh.length === 0 && this.ideas.length === 0) {
          // everything here has been seen: start again, keeping only the most recent
          this.seen = this.seen.slice(-10)
          save(SEEN_KEY, this.seen)
          fresh = await repository.getIdeas({ categories, exclude: this.seen, limit: 30 })
        }
        if (categories === this.categories) this.ideas.push(...fresh)
      } catch (err) {
        console.warn('Could not fetch ideas', err)
      } finally {
        this.loading = null
      }
    })()
    return this.loading
  }

  /** Returns the next idea, fetching more if needed. */
  async take(): Promise<Idea | null> {
    if (this.ideas.length === 0) await this.refill()
    const idea = this.ideas.shift() ?? null
    if (idea) this.markSeen(idea.id)
    if (this.ideas.length < 6) void this.refill()
    return idea
  }

  markSeen(id: string) {
    this.seen = [...this.seen.filter((s) => s !== id), id].slice(-MAX_SEEN)
    save(SEEN_KEY, this.seen)
  }
}
