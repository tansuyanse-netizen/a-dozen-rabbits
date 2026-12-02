import { useId, useState } from 'react'
import { CATEGORIES, categoryLabel, type CategoryId } from '../lib/categories'
import type { NotebookEntry } from '../lib/notebook'
import type { Idea } from '../data/types'
import { attribution } from '../data/types'
import { Dialog } from './Dialog'

interface Props {
  open: boolean
  entries: NotebookEntry[]
  onClose(): void
  onOpenIdea(idea: Idea): void
  onRemove(id: string): void
  onToggleTried(id: string): void
}

export function Notebook({ open, entries, onClose, onOpenIdea, onRemove, onToggleTried }: Props) {
  const id = useId()
  const [filter, setFilter] = useState<CategoryId | 'all'>('all')
  const shown = filter === 'all' ? entries : entries.filter((e) => e.idea.category === filter)
  const present = CATEGORIES.filter((c) => entries.some((e) => e.idea.category === c.id))

  return (
    <Dialog open={open} onClose={onClose} labelledBy={id} className="note notebook">
      <div className="notebook__head">
        <h2 id={id} className="note__title">
          Your notebook
        </h2>
        <button type="button" className="close-button" onClick={onClose} aria-label="Close notebook">
          ×
        </button>
      </div>
      <p className="notebook__intro">Ideas you've kept. They live in this browser only.</p>
      {entries.length === 0 ? (
        <p className="notebook__empty">Nothing here yet. Catch a rabbit and keep an idea you like.</p>
      ) : (
        <>
          {present.length > 1 && (
            <div className="field notebook__filter">
              <label htmlFor={`${id}-filter`}>Show</label>
              <select id={`${id}-filter`} value={filter} onChange={(e) => setFilter(e.target.value as CategoryId | 'all')}>
                <option value="all">Everything ({entries.length})</option>
                {present.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          )}
          <ul className="notebook__list">
            {shown.map(({ idea, tried }) => (
              <li key={idea.id} className={`notebook__entry ${tried ? 'is-tried' : ''}`}>
                <p className="paper__category">{categoryLabel(idea.category)}</p>
                <h3 className="notebook__title">{idea.title}</h3>
                <p className="notebook__desc">{idea.description}</p>
                <p className="paper__by">{attribution(idea)}</p>
                <div className="notebook__actions">
                  <button type="button" className="link-button" onClick={() => onOpenIdea(idea)}>
                    Open<span className="visually-hidden"> “{idea.title}”</span>
                  </button>
                  <label className="notebook__tried">
                    <input type="checkbox" checked={tried} onChange={() => onToggleTried(idea.id)} />
                    Tried it<span className="visually-hidden"> (“{idea.title}”)</span>
                  </label>
                  <button type="button" className="link-button" onClick={() => onRemove(idea.id)}>
                    Remove<span className="visually-hidden"> “{idea.title}”</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </Dialog>
  )
}
