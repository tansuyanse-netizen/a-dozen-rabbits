import type { ReactNode } from 'react'
import { CLOUDS, MEADOW } from '../lib/assets'
import type { Viewport } from './layout'

/** The painted landscape, scaled to cover the screen; rabbits and clouds share its coordinates. */
export function Meadow({ viewport, children }: { viewport: Viewport; children?: ReactNode }) {
  const { scale, offsetX, offsetY } = viewport
  return (
    <div className="meadow" aria-hidden="true">
      <div
        className="meadow__art"
        style={{ width: MEADOW.w * scale, height: MEADOW.h * scale, transform: `translate(${offsetX}px, ${offsetY}px)` }}
      >
        <img className="meadow__bg" src={MEADOW.clearSkySrc} alt="" draggable={false} />
        {CLOUDS.map((c, i) => (
          <img
            key={c.name}
            className={`meadow__cloud meadow__cloud--${i + 1}`}
            src={c.src}
            alt=""
            draggable={false}
            style={{ left: c.x * scale, top: c.y * scale, width: c.w * scale, height: c.h * scale }}
          />
        ))}
      </div>
      {children}
    </div>
  )
}
