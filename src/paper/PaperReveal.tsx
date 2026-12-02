import { useEffect, useId, useRef, useState } from 'react'
import { PAPER } from '../lib/assets'
import { categoryLabel } from '../lib/categories'
import { attribution, type Idea } from '../data/types'
import type { Point } from '../meadow/layout'
import { Dialog } from '../ui/Dialog'

interface Props {
  idea: Idea | null
  /** where the rabbit was caught, so the folded note appears from it */
  origin: Point | null
  reducedMotion: boolean
  kept: boolean
  onKeep(): void
  onRelease(): void
  onGrow(): void
  onReport(reason: string): void
}

const FRAME_MS = 80
const FLY_MS = 520

type Stage = 'folded' | 'unfolding' | 'open'

export function PaperReveal({ idea, origin, reducedMotion, kept, onKeep, onRelease, onGrow, onReport }: Props) {
  const titleId = useId()
  const [frame, setFrame] = useState(0)
  const [stage, setStage] = useState<Stage>('folded')
  const [flown, setFlown] = useState(false)
  const [reporting, setReporting] = useState(false)
  const [reason, setReason] = useState('')
  const keepRef = useRef<HTMLButtonElement>(null)
  const [shown, setShown] = useState<Idea | null>(null)

  // reset during render so a new note never paints with the previous note's open frame
  if (idea !== shown) {
    setShown(idea)
    if (idea) {
      setReporting(false)
      setReason('')
      setFrame(reducedMotion ? PAPER.frames.length - 1 : 0)
      setFlown(reducedMotion)
      setStage(reducedMotion ? 'open' : 'folded')
    }
  }

  useEffect(() => {
    if (!idea || reducedMotion) return
    const timers: number[] = []
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setFlown(true)))
    timers.push(
      window.setTimeout(() => {
        setStage('unfolding')
        for (let i = 1; i < PAPER.frames.length; i++) timers.push(window.setTimeout(() => setFrame(i), i * FRAME_MS))
        timers.push(window.setTimeout(() => setStage('open'), PAPER.frames.length * FRAME_MS))
      }, FLY_MS),
    )
    return () => {
      cancelAnimationFrame(raf)
      timers.forEach(clearTimeout)
    }
  }, [idea, reducedMotion])

  useEffect(() => {
    if (stage === 'open') keepRef.current?.focus({ preventScroll: true })
  }, [stage])

  const startOffset =
    origin && !flown ? { x: origin.x - window.innerWidth / 2, y: origin.y - window.innerHeight / 2 } : { x: 0, y: 0 }

  return (
    <Dialog open={!!idea} onClose={onRelease} labelledBy={titleId} describedBy={`${titleId}-desc`} className="reveal">
      {idea && (
        <div className="reveal__stage">
          <div
            className={`paper paper--${stage}`}
            style={{
              transform: `translate(${startOffset.x}px, ${startOffset.y}px) scale(${flown ? 1 : 0.32})`,
              transitionDuration: reducedMotion ? '0ms' : `${FLY_MS}ms`,
            }}
          >
            {PAPER.frames.map((src, i) => (
              <img key={src} className="paper__frame" src={src} alt="" aria-hidden="true" style={{ opacity: i === frame ? 1 : 0 }} />
            ))}
            <article className="paper__content" aria-hidden={stage !== 'open'}>
              <p className="paper__category">{categoryLabel(idea.category)}</p>
              <h2 id={titleId} className="paper__title">
                {idea.title}
              </h2>
              <p id={`${titleId}-desc`} className="paper__description">{idea.description}</p>
              <p className="paper__by">
                <span className="visually-hidden">Shared by </span>
                {attribution(idea)}
              </p>
              {idea.parentTitle && <p className="paper__parent">Grew from “{idea.parentTitle}”</p>}
            </article>
          </div>

          <div className={`reveal__actions ${stage === 'open' ? 'is-visible' : ''}`}>
            {reporting ? (
              <form
                className="report-form"
                onSubmit={(e) => {
                  e.preventDefault()
                  onReport(reason)
                }}
              >
                <label htmlFor={`${titleId}-reason`}>What's wrong with this note?</label>
                <select id={`${titleId}-reason`} value={reason} onChange={(e) => setReason(e.target.value)}>
                  <option value="">Choose a reason</option>
                  <option value="Unkind or harmful">Unkind or harmful</option>
                  <option value="Spam or advertising">Spam or advertising</option>
                  <option value="Not appropriate for everyone">Not appropriate for everyone</option>
                  <option value="Something else">Something else</option>
                </select>
                <div className="reveal__buttons">
                  <button type="submit" className="tag-button" disabled={!reason}>
                    Send report
                  </button>
                  <button type="button" className="tag-button tag-button--quiet" onClick={() => setReporting(false)}>
                    Never mind
                  </button>
                </div>
              </form>
            ) : (
              <>
                <div className="reveal__buttons">
                  <button ref={keepRef} type="button" className="tag-button tag-button--keep" onClick={onKeep} disabled={kept}>
                    {kept ? 'In your notebook' : 'Keep it'}
                  </button>
                  <button type="button" className="tag-button" onClick={onRelease}>
                    Let it go
                  </button>
                  <button type="button" className="tag-button tag-button--grow" onClick={onGrow}>
                    Grow it
                  </button>
                </div>
                <button type="button" className="link-button reveal__report" onClick={() => setReporting(true)}>
                  Report this note
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </Dialog>
  )
}
