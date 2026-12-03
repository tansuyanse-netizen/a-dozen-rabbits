import { teaserFor } from '../lib/teasers'
import { useCallback, useEffect, useState } from 'react'
import { repository } from '../data/repository'
import type { IdeaStatus, ModeratedIdea } from '../data/types'
import { attribution } from '../data/types'
import { categoryLabel } from '../lib/categories'

type Tab = IdeaStatus | 'reported'
const TABS: { id: Tab; label: string }[] = [
  { id: 'pending', label: 'Waiting' },
  { id: 'reported', label: 'Reported' },
  { id: 'hidden', label: 'Hidden' },
  { id: 'approved', label: 'In the meadow' },
  { id: 'rejected', label: 'Declined' },
]

export function AdminPage() {
  const admin = repository.admin
  const [user, setUser] = useState<{ email: string; isAdmin: boolean } | null | undefined>(undefined)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [tab, setTab] = useState<Tab>('pending')
  const [rows, setRows] = useState<ModeratedIdea[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    void admin.currentUser().then(setUser)
  }, [admin])

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      setRows(await admin.list(tab))
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not load ideas.')
    } finally {
      setLoading(false)
    }
  }, [admin, tab])

  useEffect(() => {
    if (user?.isAdmin) void refresh()
  }, [user, refresh])

  const moderate = async (id: string, status: IdeaStatus) => {
    try {
      await admin.moderate(id, status)
      setRows((r) => r.filter((x) => x.id !== id || tab === 'reported'))
      if (tab === 'reported') void refresh()
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'That did not work.')
    }
  }

  return (
    <main className="admin">
      <header className="admin__header">
        <h1>Meadow-keeping</h1>
        <a href="#/" className="link-button">
          Back to the meadow
        </a>
      </header>
      {repository.mode === 'local' && (
        <p className="admin__demo">
          Demo mode: no Supabase project is configured, so ideas and moderation live in this browser only.
        </p>
      )}
      {message && (
        <p className="form-error" role="alert">
          {message}
        </p>
      )}
      {user === undefined ? (
        <p>Checking who you are…</p>
      ) : !user ? (
        <form
          className="admin__login note"
          onSubmit={async (e) => {
            e.preventDefault()
            const res = await admin.signIn(email, password)
            if (!res.ok) setMessage(res.message ?? 'Could not sign in.')
            else {
              setMessage('')
              setUser(await admin.currentUser())
            }
          }}
        >
          <h2 className="note__title">Sign in</h2>
          <div className="field">
            <label htmlFor="admin-email">Email</label>
            <input id="admin-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div className="field">
            <label htmlFor="admin-password">Password</label>
            <input
              id="admin-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          <button type="submit" className="tag-button tag-button--keep">
            Sign in
          </button>
        </form>
      ) : !user.isAdmin ? (
        <div className="note">
          <p>{user.email} is signed in but is not a meadow-keeper.</p>
          <button type="button" className="tag-button" onClick={() => admin.signOut().then(() => setUser(null))}>
            Sign out
          </button>
        </div>
      ) : (
        <>
          <div className="admin__bar">
            <nav className="admin__tabs" aria-label="Idea lists">
              {TABS.map((t) => (
                <button key={t.id} type="button" className={`chip ${tab === t.id ? 'is-on' : ''}`} aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
                  {t.label}
                </button>
              ))}
            </nav>
            <span className="admin__user">
              {user.email}{' '}
              {repository.mode === 'supabase' && (
                <button type="button" className="link-button" onClick={() => admin.signOut().then(() => setUser(null))}>
                  Sign out
                </button>
              )}
            </span>
          </div>
          {loading ? (
            <p>Loading…</p>
          ) : rows.length === 0 ? (
            <p className="admin__empty">Nothing here.</p>
          ) : (
            <ul className="admin__list">
              {rows.map((idea) => (
                <li key={idea.id} className="admin__item note">
                  <p className="paper__category">
                    {categoryLabel(idea.category)} · {idea.status} · {idea.source} · found {idea.discoveryCount}×
                  </p>
                  <h2 className="notebook__title">{idea.title}</h2>
                  <p>{idea.description}</p>
                  <p className="admin__teaser">
                    Rabbit's thought: {idea.teaser ? `“${idea.teaser}”` : <em>none (uses a category fallback: “{teaserFor(idea)}”)</em>}
                  </p>
                  <p className="paper__by">
                    {attribution(idea)} · {new Date(idea.createdAt).toLocaleString()}
                  </p>
                  {idea.parentTitle && <p className="paper__parent">Grew from “{idea.parentTitle}”</p>}
                  {idea.reports.length > 0 && (
                    <details>
                      <summary>{idea.reports.length} report(s)</summary>
                      <ul>
                        {idea.reports.map((r, i) => (
                          <li key={i}>
                            {r.reason ?? 'No reason given'} · {new Date(r.createdAt).toLocaleString()}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                  <div className="reveal__buttons">
                    {idea.status !== 'approved' && (
                      <button type="button" className="tag-button tag-button--keep" onClick={() => moderate(idea.id, 'approved')}>
                        Approve
                      </button>
                    )}
                    {idea.status !== 'rejected' && (
                      <button type="button" className="tag-button" onClick={() => moderate(idea.id, 'rejected')}>
                        Decline
                      </button>
                    )}
                    {idea.status !== 'hidden' && (
                      <button type="button" className="tag-button tag-button--quiet" onClick={() => moderate(idea.id, 'hidden')}>
                        Hide
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </main>
  )
}
