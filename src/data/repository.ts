import { createLocalRepository } from './localRepo'
import { createSupabaseRepository } from './supabaseRepo'
import type { IdeaRepository } from './types'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY) as string | undefined

export const repository: IdeaRepository = url && key ? createSupabaseRepository(url, key) : createLocalRepository()
