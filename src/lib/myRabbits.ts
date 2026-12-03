import { useCallback, useState } from 'react'
import type { CategoryId } from './categories'
import { load, save } from './storage'
import { repository } from '../data/repository'
import type { ReleasedStatus } from '../data/types'

export interface ReleasedEntry {
  id: string
  title: string
  teaser: string | null
  category: CategoryId
  releasedAt: string
}

const KEY = 'my-rabbits'
const MAX = 100

/** Ideas this visitor has released. The list lives in this browser; status and catch counts come from the repository. */
export function useMyRabbits() {
  const [entries, setEntries] = useState<ReleasedEntry[]>(() => load<ReleasedEntry[]>(KEY, []))
  const [statuses, setStatuses] = useState<Record<string, ReleasedStatus>>({})
  const [checked, setChecked] = useState(false)

  const update = useCallback((fn: (prev: ReleasedEntry[]) => ReleasedEntry[]) => {
    // re-read storage so a release from another open tab isn't overwritten
    const next = fn(load<ReleasedEntry[]>(KEY, []))
    save(KEY, next)
    setEntries(next)
  }, [])

  const refresh = useCallback(async () => {
    const ids = load<ReleasedEntry[]>(KEY, []).map((e) => e.id)
    if (!ids.length) return
    try {
      const rows = await repository.getReleased(ids)
      setStatuses(Object.fromEntries(rows.map((r) => [r.id, r])))
      setChecked(true)
    } catch (err) {
      console.warn('Could not check released rabbits', err)
    }
  }, [])

  return {
    entries,
    statuses,
    checked,
    refresh,
    add: (entry: ReleasedEntry) => update((prev) => [entry, ...prev.filter((e) => e.id !== entry.id)].slice(0, MAX)),
    forget: (id: string) => update((prev) => prev.filter((e) => e.id !== id)),
  }
}
