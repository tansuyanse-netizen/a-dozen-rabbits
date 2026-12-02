import { useId } from 'react'
import { Dialog } from './Dialog'

export function IntroNote({ open, onClose }: { open: boolean; onClose(): void }) {
  const id = useId()
  return (
    <Dialog open={open} onClose={onClose} labelledBy={id} className="note intro">
      <h2 id={id} className="note__title">
        A Dozen Rabbits
      </h2>
      <blockquote className="intro__quote">
        <p>
          “Ideas are like rabbits. You get a couple and learn how to handle them, and pretty soon you have a dozen.”
        </p>
        <footer>John Steinbeck</footer>
      </blockquote>
      <p>
        Every rabbit in this meadow is carrying a small folded note: an idea left by someone, somewhere. Catch one with
        your carrot to read it.
      </p>
      <p>Keep the ones you like, let the others hop away, or grow a new idea from one and release it back into the meadow.</p>
      <p className="intro__tagline">Catch an idea. Share a thought. See what grows.</p>
      <button type="button" className="tag-button tag-button--keep" onClick={onClose} autoFocus>
        Into the meadow
      </button>
    </Dialog>
  )
}
