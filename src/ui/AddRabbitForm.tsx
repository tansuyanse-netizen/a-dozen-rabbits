import { useEffect, useId, useRef, useState } from 'react'
import { CATEGORIES, type CategoryId } from '../lib/categories'
import { LIMITS, validateIdea, type FieldErrors } from '../lib/validation'
import { load, save } from '../lib/storage'
import type { Idea, SubmitResult } from '../data/types'
import { repository } from '../data/repository'
import { Dialog } from './Dialog'

interface Props {
  open: boolean
  parent: Idea | null
  defaultCategory: CategoryId | null
  onClose(): void
  onReleased(status: 'approved' | 'pending', idea: { id: string; title: string; teaser: string | null; category: CategoryId }): void
}

type Done = { status: 'approved' | 'pending'; title: string }

export function AddRabbitForm({ open, parent, defaultCategory, onClose, onReleased }: Props) {
  const id = useId()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [teaser, setTeaser] = useState('')
  const [category, setCategory] = useState<CategoryId | ''>('')
  const [name, setName] = useState(() => load('contributor-name', ''))
  const [honeypot, setHoneypot] = useState('')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<Done | null>(null)
  const openedAt = useRef(0)

  useEffect(() => {
    if (!open) return
    openedAt.current = Date.now()
    setTitle('')
    setDescription('')
    setTeaser('')
    setCategory(parent?.category ?? defaultCategory ?? '')
    setErrors({})
    setFormError('')
    setDone(null)
    setHoneypot('')
  }, [open, parent, defaultCategory])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const fieldErrors = validateIdea({ title, description, teaser, contributorName: name, category: category as CategoryId })
    setErrors(fieldErrors)
    setFormError('')
    if (Object.keys(fieldErrors).length) {
      const first = Object.keys(fieldErrors)[0]
      document.getElementById(`${id}-${first}`)?.focus()
      return
    }
    setBusy(true)
    const result: SubmitResult = await repository.submitIdea({
      title: title.trim(),
      description: description.trim(),
      teaser: teaser.trim(),
      category: category as CategoryId,
      contributorName: name.trim(),
      parentId: parent?.id ?? null,
      honeypot,
      elapsedMs: Date.now() - openedAt.current,
    })
    setBusy(false)
    if (result.ok) {
      save('contributor-name', name.trim())
      const status = result.status === 'approved' ? 'approved' : 'pending'
      setDone({ status, title: title.trim() })
      onReleased(status, { id: result.id, title: title.trim(), teaser: teaser.trim() || null, category: category as CategoryId })
    } else if (result.field && ['title', 'description', 'teaser', 'name', 'category'].includes(result.field)) {
      setErrors({ [result.field]: result.message })
    } else {
      setFormError(result.message)
    }
  }

  const describe = (field: keyof FieldErrors, hint?: string) =>
    [errors[field] ? `${id}-${field}-error` : '', hint ? `${id}-${field}-hint` : ''].filter(Boolean).join(' ') || undefined

  return (
    <Dialog open={open} onClose={onClose} labelledBy={`${id}-heading`} className="note add-rabbit">
      {done ? (
        <div className="add-rabbit__done" role="status">
          <h2 id={`${id}-heading`} className="note__title">
            {done.status === 'approved' ? 'Off it hops!' : 'Your rabbit is resting in the burrow'}
          </h2>
          {done.status === 'approved' ? (
            <p>
              “{done.title}” is out in the meadow now, waiting for someone to catch it. You can follow it under My rabbits in
              your notebook.
            </p>
          ) : (
            <p>
              Thank you. “{done.title}” will hop out into the meadow once a meadow-keeper has had a look at it. That
              usually doesn't take long. You can follow it under My rabbits in your notebook.
            </p>
          )}
          <button type="button" className="tag-button tag-button--keep" onClick={onClose} autoFocus>
            Back to the meadow
          </button>
        </div>
      ) : (
        <form onSubmit={submit} noValidate>
          <h2 id={`${id}-heading`} className="note__title">
            {parent ? 'Grow a new idea' : 'Add a rabbit'}
          </h2>
          {parent ? (
            <p className="add-rabbit__parent">
              Growing from <strong>“{parent.title}”</strong>. What did it make you think of?
            </p>
          ) : (
            <p className="add-rabbit__intro">Leave a small idea for someone else to find.</p>
          )}

          <div className="field">
            <label htmlFor={`${id}-title`}>Title</label>
            <input
              id={`${id}-title`}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={LIMITS.title.max}
              required
              aria-invalid={!!errors.title}
              aria-describedby={describe('title')}
              autoComplete="off"
            />
            {errors.title && (
              <p id={`${id}-title-error`} className="field__error">
                {errors.title}
              </p>
            )}
          </div>

          <div className="field">
            <label htmlFor={`${id}-description`}>The idea</label>
            <textarea
              id={`${id}-description`}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={LIMITS.description.max}
              rows={4}
              required
              aria-invalid={!!errors.description}
              aria-describedby={describe('description', 'hint')}
            />
            <p id={`${id}-description-hint`} className="field__hint">
              {description.trim().length}/{LIMITS.description.max} characters. No links, please.
            </p>
            {errors.description && (
              <p id={`${id}-description-error`} className="field__error">
                {errors.description}
              </p>
            )}
          </div>

          <div className="field">
            <label htmlFor={`${id}-teaser`}>
              What is your rabbit thinking? <span className="field__optional">(optional)</span>
            </label>
            <input
              id={`${id}-teaser`}
              value={teaser}
              onChange={(e) => setTeaser(e.target.value)}
              maxLength={LIMITS.teaser.max}
              aria-invalid={!!errors.teaser}
              aria-describedby={describe('teaser', 'hint')}
              autoComplete="off"
            />
            <p id={`${id}-teaser-hint`} className="field__hint">
              Give your rabbit a little thought that might tempt someone to catch it. {teaser.trim().length}/
              {LIMITS.teaser.max}
            </p>
            {errors.teaser && (
              <p id={`${id}-teaser-error`} className="field__error">
                {errors.teaser}
              </p>
            )}
          </div>

          <div className="field">
            <label htmlFor={`${id}-category`}>What kind of idea is it?</label>
            <select
              id={`${id}-category`}
              value={category}
              onChange={(e) => setCategory(e.target.value as CategoryId)}
              required
              aria-invalid={!!errors.category}
              aria-describedby={describe('category')}
            >
              <option value="">Choose one</option>
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            {errors.category && (
              <p id={`${id}-category-error`} className="field__error">
                {errors.category}
              </p>
            )}
          </div>

          <div className="field">
            <label htmlFor={`${id}-name`}>
              Your name <span className="field__optional">(optional)</span>
            </label>
            <input
              id={`${id}-name`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={LIMITS.name.max}
              aria-invalid={!!errors.name}
              aria-describedby={describe('name', 'hint')}
              autoComplete="nickname"
            />
            <p id={`${id}-name-hint`} className="field__hint">
              Leave it blank to stay anonymous.
            </p>
            {errors.name && (
              <p id={`${id}-name-error`} className="field__error">
                {errors.name}
              </p>
            )}
          </div>

          <div className="honeypot" aria-hidden="true">
            <label htmlFor={`${id}-website`}>Website</label>
            <input id={`${id}-website`} tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />
          </div>

          {formError && (
            <p className="form-error" role="alert">
              {formError}
            </p>
          )}

          <p className="add-rabbit__note">New rabbits are read by a meadow-keeper before they hop out, to keep the meadow kind.</p>

          <div className="reveal__buttons">
            <button type="submit" className="tag-button tag-button--keep" disabled={busy}>
              {busy ? 'Releasing…' : 'Release the rabbit'}
            </button>
            <button type="button" className="tag-button tag-button--quiet" onClick={onClose}>
              Not now
            </button>
          </div>
        </form>
      )}
    </Dialog>
  )
}
