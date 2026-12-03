import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Meadow } from './meadow/Meadow'
import { computeViewport, type Point } from './meadow/layout'
import { RabbitField, type RabbitFieldHandle } from './rabbits/RabbitField'
import { CHARACTERS } from './rabbits/characters'
import { PaperReveal } from './paper/PaperReveal'
import { IntroNote } from './ui/IntroNote'
import { CategoryFilter } from './ui/CategoryFilter'
import { AddRabbitForm } from './ui/AddRabbitForm'
import { Notebook } from './ui/Notebook'
import { AdminPage } from './admin/AdminPage'
import { IdeaPool } from './data/ideaPool'
import { repository } from './data/repository'
import type { Idea } from './data/types'
import { useNotebook } from './lib/notebook'
import { useMyRabbits } from './lib/myRabbits'
import { useReducedMotion } from './lib/useReducedMotion'
import { load, save } from './lib/storage'
import { MEADOW, PAPER, CURSOR, asset, preload, preloadAll } from './lib/assets'
import { isCategory, type CategoryId } from './lib/categories'

interface Reveal {
  idea: Idea
  origin: Point | null
  rabbitKey: number | null
}

function useHashRoute() {
  const [hash, setHash] = useState(() => window.location.hash)
  useEffect(() => {
    const onChange = () => setHash(window.location.hash)
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return hash
}

function useViewport() {
  const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }))
  useEffect(() => {
    const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return useMemo(() => computeViewport(size.w, size.h), [size])
}

export default function App() {
  const hash = useHashRoute()
  if (hash.startsWith('#/admin')) return <AdminPage />
  return <MeadowApp />
}

function MeadowApp() {
  const viewport = useViewport()
  const reducedMotion = useReducedMotion()
  const notebook = useNotebook()
  const myRabbits = useMyRabbits()
  const field = useRef<RabbitFieldHandle>(null)
  const pool = useMemo(() => new IdeaPool(), [])
  const [ready, setReady] = useState(false)
  const [categories, setCategories] = useState<CategoryId[]>(() => load<string[]>('categories', []).filter(isCategory))
  const [reveal, setReveal] = useState<Reveal | null>(null)
  const [introOpen, setIntroOpen] = useState(() => !load('intro-seen', false))
  const [filterOpen, setFilterOpen] = useState(false)
  const [notebookOpen, setNotebookOpen] = useState(false)
  const [growFrom, setGrowFrom] = useState<Idea | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [toast, setToast] = useState('')
  const [taps, setTaps] = useState<{ id: number; x: number; y: number }[]>([])
  const catching = useRef(false)

  useEffect(() => {
    void preload(MEADOW.clearSkySrc).then(() => setReady(true))
    const sprites = CHARACTERS.flatMap((c) => Object.values(c.poses).map((p) => p.src))
    void preloadAll([...PAPER.frames, ...sprites, CURSOR.src, CURSOR.src2x, asset('effects/thought-bubble.png')])
  }, [])

  useEffect(() => {
    save('categories', categories)
    void pool.setCategories(categories)
  }, [categories, pool])

  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(''), 4000)
    return () => clearTimeout(t)
  }, [toast])

  const onCatch = useCallback(
    async (rabbitKey: number, origin: Point, carried: Idea | null) => {
      if (catching.current) return
      catching.current = true
      const idea = carried ?? (await pool.take())
      catching.current = false
      if (!idea) {
        field.current?.release(rabbitKey)
        setToast(
          categories.length
            ? 'This rabbit had nothing to carry. Try choosing more kinds of idea.'
            : 'This rabbit had nothing to carry just now.',
        )
        return
      }
      pool.markSeen(idea.id)
      void repository.recordDiscovery(idea.id)
      setReveal({ idea, origin, rabbitKey })
    },
    [pool, categories.length],
  )

  const closeReveal = () => {
    if (reveal?.rabbitKey != null) field.current?.release(reveal.rabbitKey)
    setReveal(null)
  }

  const tap = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' || reducedMotion) return
    const id = Date.now() + Math.random()
    setTaps((t) => [...t.slice(-4), { id, x: e.clientX, y: e.clientY }])
    window.setTimeout(() => setTaps((t) => t.filter((x) => x.id !== id)), 700)
  }

  return (
    <div className={`app ${ready ? 'is-ready' : ''}`} onPointerDown={tap}>
      <h1 className="visually-hidden">A Dozen Rabbits</h1>
      <main className="meadow-wrap" aria-label="The meadow">
        <Meadow viewport={viewport} />
        <RabbitField
          ref={field}
          viewport={viewport}
          reducedMotion={reducedMotion}
          paused={introOpen || addOpen || !!reveal}
          ideas={pool}
          onCatch={(key, at, _character, idea) => void onCatch(key, at, idea)}
        />
        {taps.map((t) => (
          <span key={t.id} className="tap-ring" style={{ left: t.x, top: t.y }} aria-hidden="true" />
        ))}
      </main>

      <header className="hud hud--top">
        <div className="brand">
          <p className="brand__name">A Dozen Rabbits</p>
          <p className="brand__tagline">Ideas are like rabbits. Catch an idea, and it may lead to a dozen more...</p>
        </div>
        <nav className="hud__nav" aria-label="Meadow tools">
          <button type="button" className="tag-button" onClick={() => setFilterOpen(true)}>
            {categories.length ? `Kinds of idea (${categories.length})` : 'Kinds of idea'}
          </button>
          <button type="button" className="tag-button" onClick={() => setNotebookOpen(true)}>
            Notebook{notebook.entries.length ? ` (${notebook.entries.length})` : ''}
          </button>
          <button type="button" className="tag-button tag-button--round" onClick={() => setIntroOpen(true)} aria-label="About the meadow">
            ?
          </button>
        </nav>
      </header>

      <footer className="hud hud--bottom">
        <button
          type="button"
          className="tag-button tag-button--add"
          onClick={() => {
            setGrowFrom(null)
            setAddOpen(true)
          }}
        >
          Add a rabbit
        </button>
        <button type="button" className="tag-button tag-button--quiet" onClick={() => field.current?.catchAny()}>
          Catch one for me
        </button>
      </footer>

      <p className={`toast ${toast ? 'is-visible' : ''}`} role="status" aria-live="polite">
        {toast}
      </p>

      <PaperReveal
        idea={reveal?.idea ?? null}
        origin={reveal?.origin ?? null}
        reducedMotion={reducedMotion}
        kept={!!reveal && notebook.has(reveal.idea.id)}
        onKeep={() => {
          if (!reveal) return
          notebook.keep(reveal.idea)
          setToast(`“${reveal.idea.title}” is tucked into your notebook.`)
          closeReveal()
        }}
        onRelease={closeReveal}
        onGrow={() => {
          if (!reveal) return
          setGrowFrom(reveal.idea)
          closeReveal()
          setAddOpen(true)
        }}
        onReport={(reason) => {
          if (!reveal) return
          void repository.reportIdea(reveal.idea.id, reason)
          setToast('Thank you. A meadow-keeper will take a look.')
          closeReveal()
        }}
      />

      <IntroNote
        open={introOpen}
        onClose={() => {
          save('intro-seen', true)
          setIntroOpen(false)
        }}
      />
      <CategoryFilter open={filterOpen} selected={categories} onChange={setCategories} onClose={() => setFilterOpen(false)} />
      <Notebook
        open={notebookOpen}
        entries={notebook.entries}
        onClose={() => setNotebookOpen(false)}
        onOpenIdea={(idea) => {
          setNotebookOpen(false)
          setReveal({ idea, origin: null, rabbitKey: null })
        }}
        onRemove={notebook.remove}
        onToggleTried={notebook.toggleTried}
        released={myRabbits.entries}
        releasedStatus={myRabbits.statuses}
        releasedChecked={myRabbits.checked}
        onCheckReleased={myRabbits.refresh}
        onForget={myRabbits.forget}
      />
      <AddRabbitForm
        open={addOpen}
        parent={growFrom}
        defaultCategory={categories.length === 1 ? categories[0] : null}
        onClose={() => setAddOpen(false)}
        onReleased={(_status, idea) => {
          myRabbits.add({ ...idea, releasedAt: new Date().toISOString() })
          window.setTimeout(() => field.current?.welcomeNewRabbit(), 300)
        }}
      />
    </div>
  )
}
