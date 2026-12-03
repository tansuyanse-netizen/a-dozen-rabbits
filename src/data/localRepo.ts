import seed from './seed-ideas.json'
import { isCategory, type CategoryId } from '../lib/categories'
import { load, save } from '../lib/storage'
import { LIMITS, normaliseTitle, validateIdea } from '../lib/validation'
import type { Idea, IdeaRepository, IdeaStatus, ModeratedIdea, NewIdea, SubmitResult } from './types'

/**
 * Browser-only stand-in for Supabase, used when no Supabase env vars are set.
 * Curated ideas come from the bundled seed; contributions live in localStorage.
 */
interface StoredIdea extends ModeratedIdea {
  discoveryCount: number
}

const KEY = 'local-ideas'
const LOG_KEY = 'local-submission-log'

function seedIdeas(): StoredIdea[] {
  return (seed as { title: string; description: string; teaser?: string; category: string }[])
    .filter((s) => isCategory(s.category))
    .map((s) => ({
      // keyed by title so saved notebook/report/moderation state never attaches to a rewritten idea
      id: `seed-${s.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`,
      title: s.title,
      description: s.description,
      teaser: s.teaser ?? null,
      category: s.category as CategoryId,
      contributorName: null,
      createdAt: '2026-12-01T00:00:00.000Z',
      source: 'curated' as const,
      parentId: null,
      parentTitle: null,
      status: 'approved' as const,
      discoveryCount: 0,
      reportCount: 0,
      reports: [],
    }))
}

function all(): StoredIdea[] {
  const community = load<StoredIdea[]>(KEY, [])
  const counts = load<Record<string, number>>('local-discoveries', {})
  const reports = load<Record<string, ModeratedIdea['reports']>>('local-reports', {})
  const overrides = load<Record<string, IdeaStatus>>('local-seed-status', {})
  const seeded = seedIdeas().map((i) => ({
    ...i,
    status: overrides[i.id] ?? i.status,
    discoveryCount: counts[i.id] ?? 0,
    reports: reports[i.id] ?? [],
    reportCount: (reports[i.id] ?? []).length,
  }))
  return [...seeded, ...community]
}

function withParent(idea: StoredIdea, ideas: StoredIdea[]): Idea {
  const parent = idea.parentId ? ideas.find((p) => p.id === idea.parentId && p.status === 'approved') : undefined
  return {
    id: idea.id,
    title: idea.title,
    description: idea.description,
    teaser: idea.teaser ?? null,
    category: idea.category,
    contributorName: idea.contributorName,
    createdAt: idea.createdAt,
    source: idea.source,
    parentId: idea.parentId,
    parentTitle: parent?.title ?? null,
  }
}

function setStatus(id: string, status: IdeaStatus) {
  if (id.startsWith('seed-')) {
    const overrides = load<Record<string, IdeaStatus>>('local-seed-status', {})
    overrides[id] = status
    save('local-seed-status', overrides)
    if (status === 'approved') {
      const reports = load<Record<string, ModeratedIdea['reports']>>('local-reports', {})
      delete reports[id]
      save('local-reports', reports)
    }
    return
  }
  const community = load<StoredIdea[]>(KEY, [])
  save(
    KEY,
    community.map((i) => (i.id === id ? { ...i, status, ...(status === 'approved' ? { reports: [], reportCount: 0 } : {}) } : i)),
  )
}

function shuffle<T>(items: T[]): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export function createLocalRepository(): IdeaRepository {
  return {
    mode: 'local',

    async getIdeas({ categories, exclude, limit }) {
      const ideas = all()
      const pool = ideas.filter(
        (i) => i.status === 'approved' && (categories.length === 0 || categories.includes(i.category)) && !exclude.includes(i.id),
      )
      return shuffle(pool)
        .slice(0, limit)
        .map((i) => withParent(i, ideas))
    },

    async recordDiscovery(id) {
      if (id.startsWith('seed-')) {
        const counts = load<Record<string, number>>('local-discoveries', {})
        counts[id] = (counts[id] ?? 0) + 1
        save('local-discoveries', counts)
      } else {
        save(
          KEY,
          load<StoredIdea[]>(KEY, []).map((i) => (i.id === id ? { ...i, discoveryCount: i.discoveryCount + 1 } : i)),
        )
      }
    },

    async submitIdea(input: NewIdea): Promise<SubmitResult> {
      if (input.honeypot || input.elapsedMs < LIMITS.minElapsedMs)
        return { ok: false, error: 'spam', message: 'That was a little too quick. Take a breath and try again.' }
      const now = Date.now()
      const log = load<number[]>(LOG_KEY, []).filter((t) => now - t < 86_400_000)
      if (log.filter((t) => now - t < 600_000).length >= 3 || log.length >= 12)
        return { ok: false, error: 'rate_limited', message: 'The meadow is full for now. Please come back a little later.' }
      save(LOG_KEY, [...log, now])
      const errors = validateIdea(input)
      const first = Object.entries(errors)[0]
      if (first) return { ok: false, error: 'invalid', field: first[0], message: first[1] }
      const ideas = all()
      const key = normaliseTitle(input.title)
      if (ideas.some((i) => (i.status === 'approved' || i.status === 'pending') && normaliseTitle(i.title) === key))
        return {
          ok: false,
          error: 'duplicate',
          field: 'title',
          message: 'A rabbit with that name is already in the meadow. Could you give yours a different title?',
        }
      const parentOk = input.parentId && ideas.some((i) => i.id === input.parentId && i.status === 'approved')
      const idea: StoredIdea = {
        id: `local-${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        title: input.title.trim().replace(/\s+/g, ' '),
        description: input.description.trim(),
        teaser: input.teaser.trim().replace(/\s+/g, ' ') || null,
        category: input.category,
        contributorName: input.contributorName.trim() || null,
        createdAt: new Date(now).toISOString(),
        source: 'community',
        parentId: parentOk ? input.parentId : null,
        parentTitle: null,
        status: 'pending',
        discoveryCount: 0,
        reportCount: 0,
        reports: [],
      }
      save(KEY, [...load<StoredIdea[]>(KEY, []), idea])
      return { ok: true, id: idea.id, status: idea.status }
    },

    async getReleased(ids) {
      const wanted = new Set(ids)
      return load<StoredIdea[]>(KEY, [])
        .filter((i) => wanted.has(i.id))
        .map((i) => ({ id: i.id, status: i.status, discoveryCount: i.discoveryCount }))
    },

    async reportIdea(id, reason) {
      const entry = { reason: reason.trim() || null, createdAt: new Date().toISOString() }
      if (id.startsWith('seed-')) {
        const reports = load<Record<string, ModeratedIdea['reports']>>('local-reports', {})
        reports[id] = [...(reports[id] ?? []), entry]
        save('local-reports', reports)
        if (reports[id].length >= 3) setStatus(id, 'hidden')
      } else {
        save(
          KEY,
          load<StoredIdea[]>(KEY, []).map((i) =>
            i.id === id
              ? { ...i, reports: [...i.reports, entry], reportCount: i.reportCount + 1, status: i.reportCount + 1 >= 3 ? 'hidden' : i.status }
              : i,
          ),
        )
      }
    },

    admin: {
      async currentUser() {
        return { email: 'demo mode', isAdmin: true }
      },
      async signIn() {
        return { ok: true }
      },
      async signOut() {},
      async list(status) {
        const ideas = all()
        const rows = status === 'reported' ? ideas.filter((i) => i.reportCount > 0) : ideas.filter((i) => i.status === status)
        return rows
          .map((i) => ({ ...i, parentTitle: withParent(i, ideas).parentTitle }))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      },
      async moderate(id, status) {
        setStatus(id, status)
      },
    },
  }
}
