import type { CategoryId } from '../lib/categories'

export type IdeaStatus = 'pending' | 'approved' | 'rejected' | 'hidden'

export interface Idea {
  id: string
  title: string
  description: string
  /** the rabbit's thought: a short hint shown before the idea is caught; null means use a category fallback */
  teaser: string | null
  category: CategoryId
  contributorName: string | null
  createdAt: string
  source: 'curated' | 'community'
  parentId: string | null
  parentTitle: string | null
}

export interface ModeratedIdea extends Idea {
  status: IdeaStatus
  discoveryCount: number
  reportCount: number
  reports: { reason: string | null; createdAt: string }[]
}

export interface NewIdea {
  title: string
  description: string
  teaser: string
  category: CategoryId
  contributorName: string
  parentId: string | null
  /** hidden field that only bots fill in */
  honeypot: string
  /** how long the form was open; implausibly fast submissions are rejected */
  elapsedMs: number
}

export type SubmitResult =
  | { ok: true; id: string; status: IdeaStatus }
  | { ok: false; error: 'spam' | 'rate_limited' | 'invalid' | 'duplicate' | 'network'; field?: string; message: string }

/** What a contributor can see about an idea they released. */
export interface ReleasedStatus {
  id: string
  status: IdeaStatus
  discoveryCount: number
}

export interface GetIdeasOptions {
  categories: CategoryId[]
  exclude: string[]
  limit: number
}

export interface AdminApi {
  /** null when nobody is signed in */
  currentUser(): Promise<{ email: string; isAdmin: boolean } | null>
  signIn(email: string, password: string): Promise<{ ok: boolean; message?: string }>
  signOut(): Promise<void>
  list(status: IdeaStatus | 'reported'): Promise<ModeratedIdea[]>
  moderate(id: string, status: IdeaStatus, note?: string): Promise<void>
}

export interface IdeaRepository {
  mode: 'supabase' | 'local'
  getIdeas(options: GetIdeasOptions): Promise<Idea[]>
  recordDiscovery(id: string): Promise<void>
  submitIdea(idea: NewIdea): Promise<SubmitResult>
  reportIdea(id: string, reason: string): Promise<void>
  /** status and catch count of community ideas, by id (for "My rabbits") */
  getReleased(ids: string[]): Promise<ReleasedStatus[]>
  admin: AdminApi
}

export const ANONYMOUS_NAMES = [
  'An anonymous daydreamer',
  'A quiet wanderer',
  'Someone with muddy boots',
  'A passing cloud-watcher',
]

export function attribution(idea: Pick<Idea, 'contributorName' | 'source' | 'id'>): string {
  if (idea.contributorName) return idea.contributorName
  if (idea.source === 'curated') return 'From the meadow-keepers'
  let h = 0
  for (const ch of idea.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return ANONYMOUS_NAMES[h % ANONYMOUS_NAMES.length]
}
