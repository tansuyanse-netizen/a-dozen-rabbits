import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { CategoryId } from '../lib/categories'
import type { Idea, IdeaRepository, IdeaStatus, ModeratedIdea, SubmitResult } from './types'

interface IdeaRow {
  id: string
  title: string
  description: string
  teaser: string | null
  category: CategoryId
  contributor_name: string | null
  created_at: string
  source: 'curated' | 'community'
  parent_id: string | null
  parent_title?: string | null
}

interface ModeratedRow extends IdeaRow {
  status: IdeaStatus
  discovery_count: number
  report_count: number
  parent?: { title: string } | null
  idea_reports?: { reason: string | null; created_at: string; resolved: boolean }[]
}

const toIdea = (r: IdeaRow): Idea => ({
  id: r.id,
  title: r.title,
  description: r.description,
  teaser: r.teaser ?? null,
  category: r.category,
  contributorName: r.contributor_name,
  createdAt: r.created_at,
  source: r.source,
  parentId: r.parent_id,
  parentTitle: r.parent_title ?? null,
})

const isUuid = (s: string) => /^[0-9a-f-]{36}$/i.test(s)

export function createSupabaseRepository(url: string, anonKey: string): IdeaRepository {
  const client: SupabaseClient = createClient(url, anonKey, {
    auth: { persistSession: true, autoRefreshToken: true },
  })

  return {
    mode: 'supabase',

    async getIdeas({ categories, exclude, limit }) {
      const { data, error } = await client.rpc('get_ideas', {
        p_categories: categories.length ? categories : null,
        p_exclude: exclude.filter(isUuid).slice(-500),
        p_limit: limit,
      })
      if (error) throw error
      return (data as IdeaRow[]).map(toIdea)
    },

    async recordDiscovery(id) {
      if (!isUuid(id)) return
      await client.rpc('record_discovery', { p_id: id })
    },

    async submitIdea(idea): Promise<SubmitResult> {
      const { data, error } = await client.rpc('submit_idea', {
        p_title: idea.title,
        p_description: idea.description,
        p_teaser: idea.teaser || null,
        p_category: idea.category,
        p_contributor_name: idea.contributorName || null,
        p_parent_id: idea.parentId && isUuid(idea.parentId) ? idea.parentId : null,
        p_honeypot: idea.honeypot || null,
        p_elapsed_ms: Math.round(idea.elapsedMs),
      })
      if (error)
        return { ok: false, error: 'network', message: "The meadow couldn't hear you just now. Please try again in a moment." }
      return data as SubmitResult
    },

    async getReleased(ids) {
      const valid = ids.filter(isUuid).slice(0, 100)
      if (!valid.length) return []
      const { data, error } = await client.rpc('get_released', { p_ids: valid })
      if (error) throw error
      return (data as { id: string; status: IdeaStatus; discovery_count: number }[]).map((r) => ({
        id: r.id,
        status: r.status,
        discoveryCount: r.discovery_count,
      }))
    },

    async reportIdea(id, reason) {
      if (!isUuid(id)) return
      await client.rpc('report_idea', { p_id: id, p_reason: reason || null })
    },

    admin: {
      async currentUser() {
        const { data } = await client.auth.getUser()
        if (!data.user) return null
        const { data: isAdmin } = await client.rpc('is_admin')
        return { email: data.user.email ?? 'unknown', isAdmin: Boolean(isAdmin) }
      },
      async signIn(email, password) {
        const { error } = await client.auth.signInWithPassword({ email, password })
        return error ? { ok: false, message: error.message } : { ok: true }
      },
      async signOut() {
        await client.auth.signOut()
      },
      async list(status) {
        let query = client
          .from('ideas')
          .select(
            'id,title,description,teaser,category,contributor_name,created_at,source,parent_id,status,discovery_count,report_count,parent:parent_id(title),idea_reports(reason,created_at,resolved)',
          )
          .order('created_at', { ascending: false })
          .limit(200)
        query = status === 'reported' ? query.gt('report_count', 0) : query.eq('status', status)
        const { data, error } = await query
        if (error) throw error
        return (data as unknown as ModeratedRow[]).map(
          (r): ModeratedIdea => ({
            ...toIdea({ ...r, parent_title: r.parent?.title ?? null }),
            status: r.status,
            discoveryCount: r.discovery_count,
            reportCount: r.report_count,
            reports: (r.idea_reports ?? [])
              .filter((x) => !x.resolved)
              .map((x) => ({ reason: x.reason, createdAt: x.created_at })),
          }),
        )
      },
      async moderate(id, status, note) {
        const { error } = await client.rpc('moderate_idea', { p_id: id, p_status: status, p_note: note ?? null })
        if (error) throw error
      },
    },
  }
}
