import { useEffect, useRef } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useReducedMotion } from 'motion/react'

gsap.registerPlugin(ScrollTrigger)
const words = 'When floodwaters rise, the first question is simple: how much land is underwater, and what was on it? Satellites already see it. FloodLens makes it easier to explore.'

export default function Statement() {
  const root = useRef<HTMLElement>(null)
  const reduced = useReducedMotion()
  useEffect(() => {
    if (reduced || !root.current) return
    const ctx = gsap.context(() => {
      const pieces = gsap.utils.toArray<HTMLElement>('.fl-statement-word')
      gsap.to(pieces, { color: '#e9ebf1', stagger: .055, ease: 'none', scrollTrigger: { trigger: root.current, start: 'top 72%', end: 'bottom 65%', scrub: .6 } })
    }, root.current)
    return () => ctx.revert()
  }, [reduced])
  return <section className="fl-statement fl-section" id="context" ref={root} aria-label="Why FloodLens">
    <p className="fl-eyebrow">A CLEARER WAY TO READ A FLOOD</p>
    <p className="fl-statement-copy">{words.split(' ').map((word, index) => <span className="fl-statement-word" key={`${word}-${index}`}>{word}{' '}</span>)}</p>
  </section>
}
