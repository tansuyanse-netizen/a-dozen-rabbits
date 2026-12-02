import { useId } from 'react'
import { CATEGORIES, type CategoryId } from '../lib/categories'
import { Dialog } from './Dialog'

interface Props {
  open: boolean
  selected: CategoryId[]
  onChange(next: CategoryId[]): void
  onClose(): void
}

/** An empty selection means every kind of idea. */
export function CategoryFilter({ open, selected, onChange, onClose }: Props) {
  const id = useId()
  const toggle = (c: CategoryId) => onChange(selected.includes(c) ? selected.filter((s) => s !== c) : [...selected, c])
  return (
    <Dialog open={open} onClose={onClose} labelledBy={id} className="note filter">
      <h2 id={id} className="note__title">
        Which rabbits would you like to meet?
      </h2>
      <fieldset className="filter__options">
        <legend className="visually-hidden">Kinds of idea</legend>
        <label className={`chip ${selected.length === 0 ? 'is-on' : ''}`}>
          <input type="checkbox" checked={selected.length === 0} onChange={() => onChange([])} />
          <span>
            <strong>All kinds</strong>
            <small>Whatever the meadow brings.</small>
          </span>
        </label>
        {CATEGORIES.map((c) => (
          <label key={c.id} className={`chip ${selected.includes(c.id) ? 'is-on' : ''}`}>
            <input type="checkbox" checked={selected.includes(c.id)} onChange={() => toggle(c.id)} />
            <span>
              <strong>{c.label}</strong>
              <small>{c.blurb}</small>
            </span>
          </label>
        ))}
      </fieldset>
      <button type="button" className="tag-button tag-button--keep" onClick={onClose}>
        Back to the meadow
      </button>
    </Dialog>
  )
}
