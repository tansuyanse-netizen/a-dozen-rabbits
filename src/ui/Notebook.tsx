import { useEffect, useId, useState } from 'react'
import { CATEGORIES, categoryLabel, type CategoryId } from '../lib/categories'
import type { NotebookEntry } from '../lib/notebook'
import type { ReleasedEntry } from '../lib/myRabbits'
import type { Idea, IdeaStatus, ReleasedStatus } from '../data/types'
import { attribution } from '../data/types'
import { Dialog } from './Dialog'

interface Props {
  open: boolean
  entries: NotebookEntry[]
  onClose(): void
  onOpenIdea(idea: Idea): void
  onRemove(id: string): void
  onToggleTried(id: string): void
  released: ReleasedEntry[]
  releasedStatus: Record<string, ReleasedStatus>
  releasedChecked: boolean
  onCheckReleased(): void
  onForget(id: string): void
}

const STATUS: Record<IdeaStatus, { label: string; note: string }> = {
  pending: { label: 'Resting in the burrow', note: 'Waiting for a meadow-keeper to have a look.' },
  approved: { label: 'In the meadow', note: 'Out there waiting to be caught.' },
  hidden: { label: 'Taking a break', note: 'A meadow-keeper is having another look at it.' },
  rejected: { label: 'Not released', note: "A meadow-keeper decided this one wasn't right for the meadow." },
}

const caughtText = (n: number) => (n === 0 ? 'Not caught yet' : n === 1 ? 'Caught once' : `Caught ${n} times`)

export function Notebook(props: Props) {
  const { open, entries, onClose, onOpenIdea, onRemove, onToggleTried } = props
  const { released, releasedStatus, releasedChecked, onCheckReleased, onForget } = props
  const id = useId()
  const [tab, setTab] = useState<'kept' | 'mine'>('kept')
  const [filter, setFilter] = useState<CategoryId | 'all'>('all')

  useEffect(() => {
    if (open && tab === 'mine') onCheckReleased()
  }, [open, tab, onCheckReleased])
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
      <div className="notebook__tabs" role="group" aria-label="Notebook pages">
        <button type="button" className="notebook__tab" aria-pressed={tab === 'kept'} onClick={() => setTab('kept')}>
          Kept ideas{entries.length ? ` (${entries.length})` : ''}
        </button>
        <button type="button" className="notebook__tab" aria-pressed={tab === 'mine'} onClick={() => setTab('mine')}>
          My rabbits{released.length ? ` (${released.length})` : ''}
        </button>
      </div>
      {tab === 'mine' ? (
        <>
          <p className="notebook__intro">Ideas you've released. This list lives in this browser only.</p>
          {released.length === 0 ? (
            <p className="notebook__empty">You haven't released a rabbit yet. Use “Add a rabbit” to leave an idea for someone else.</p>
          ) : (
            <ul className="notebook__list">
              {released.map((r) => {
                const s = releasedStatus[r.id]
                const info = s ? STATUS[s.status] : null
                return (
                  <li key={r.id} className="notebook__entry">
                    <p className="paper__category">{categoryLabel(r.category)}</p>
                    <h3 className="notebook__title">{r.title}</h3>
                    {r.teaser && <p className="notebook__teaser">Thinking: “{r.teaser}”</p>}
                    <p className="notebook__status" data-status={s?.status ?? 'unknown'}>
                      {info ? (
                        <>
                          <strong>{info.label}</strong>
                          {s.status === 'approved' || s.discoveryCount > 0 ? ` · ${caughtText(s.discoveryCount)}` : ''}
                          <span className="notebook__status-note">{info.note}</span>
                        </>
                      ) : releasedChecked ? (
                        <strong>Couldn't find this rabbit in the meadow</strong>
                      ) : (
                        <strong>Checking on it…</strong>
                      )}
                    </p>
                    <div className="notebook__actions">
                      <span className="notebook__date">Released {new Date(r.releasedAt).toLocaleDateString()}</span>
                      <button type="button" className="link-button" onClick={() => onForget(r.id)}>
                        Remove from list<span className="visually-hidden"> “{r.title}”</span>
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </>
      ) : entries.length === 0 ? (
        <>
          <p className="notebook__intro">Ideas you've kept. They live in this browser only.</p>
          <p className="notebook__empty">Nothing here yet. Catch a rabbit and keep an idea you like.</p>
        </>
      ) : (
        <>
          <p className="notebook__intro">Ideas you've kept. They live in this browser only.</p>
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
