import type { PointerEvent, ReactNode } from 'react'

export default function SpotlightCard({ children, className = '' }: { children: ReactNode; className?: string }) {
  function track(event: PointerEvent<HTMLElement>) {
    const bounds = event.currentTarget.getBoundingClientRect()
    event.currentTarget.style.setProperty('--spot-x', `${event.clientX - bounds.left}px`)
    event.currentTarget.style.setProperty('--spot-y', `${event.clientY - bounds.top}px`)
  }
  return <article className={`spotlight-card ${className}`} onPointerMove={track}>{children}</article>
}
