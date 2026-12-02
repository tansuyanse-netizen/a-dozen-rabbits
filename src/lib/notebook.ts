import { useCallback, useState } from 'react'
import type { Idea } from '../data/types'
import { load, save } from './storage'

export interface NotebookEntry {
  idea: Idea
  savedAt: string
  tried: boolean
}

const KEY = 'notebook'

export function useNotebook() {
  const [entries, setEntries] = useState<NotebookEntry[]>(() => load<NotebookEntry[]>(KEY, []))

  const update = useCallback((fn: (prev: NotebookEntry[]) => NotebookEntry[]) => {
    setEntries((prev) => {
      const next = fn(prev)
      save(KEY, next)
      return next
    })
  }, [])

  return {
    entries,
    has: (id: string) => entries.some((e) => e.idea.id === id),
    keep: (idea: Idea) =>
      update((prev) => (prev.some((e) => e.idea.id === idea.id) ? prev : [{ idea, savedAt: new Date().toISOString(), tried: false }, ...prev])),
    remove: (id: string) => update((prev) => prev.filter((e) => e.idea.id !== id)),
    toggleTried: (id: string) => update((prev) => prev.map((e) => (e.idea.id === id ? { ...e, tried: !e.tried } : e))),
  }
}
