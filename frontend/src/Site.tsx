import { useEffect, useRef, useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { AnimatePresence, motion, useScroll } from 'motion/react'
import Lenis from 'lenis'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { ArrowUpRight, Code2, Menu, Satellite, X } from 'lucide-react'
import './Site.css'

gsap.registerPlugin(ScrollTrigger)

export default function Site() {
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const dashboard = location.pathname === '/app'
  const landing = location.pathname === '/'
  const { scrollYProgress } = useScroll()
  const progress = useRef<HTMLDivElement>(null)
  useEffect(() => scrollYProgress.on('change', value => {
    if (progress.current) progress.current.style.transform = `scaleX(${value})`
  }), [scrollYProgress])
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const lenis = new Lenis({ duration: 1.05, smoothWheel: true, touchMultiplier: 1.2 })
    const tick = (time: number) => lenis.raf(time * 1000)
    const updateScroll = () => ScrollTrigger.update()
    lenis.on('scroll', updateScroll)
    gsap.ticker.add(tick)
    gsap.ticker.lagSmoothing(0)
    return () => { gsap.ticker.remove(tick); lenis.off('scroll', updateScroll); lenis.destroy() }
  }, [])
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }) }, [location.pathname])
  useEffect(() => {
    const move = (event: PointerEvent) => {
      document.documentElement.style.setProperty('--pointer-x', `${event.clientX}px`)
      document.documentElement.style.setProperty('--pointer-y', `${event.clientY}px`)
    }
    window.addEventListener('pointermove', move, { passive: true })
    return () => window.removeEventListener('pointermove', move)
  }, [])

  return <div className={`${dashboard ? 'site-shell dashboard-route' : 'site-shell'}${landing ? ' landing-site' : ''}`}>
    {!dashboard && !landing && <div ref={progress} className="scroll-progress" aria-hidden="true" />}
    {!dashboard && <header className={`site-nav${landing ? ' landing-nav' : ''}`}>
      <Link className="site-brand" to="/" aria-label="FloodLens home">{landing ? 'FloodLens' : <><span><Satellite size={18} strokeWidth={1.5}/></span>FloodLens</>}</Link>
      {!landing && <><button className="nav-menu-toggle" aria-label={menuOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X/> : <Menu/>}</button>
        <nav className={menuOpen ? 'site-links is-open' : 'site-links'} aria-label="Main navigation">
          <Link to="/scenes" onClick={() => setMenuOpen(false)}>Scenes</Link><Link to="/explore" onClick={() => setMenuOpen(false)}>Explore</Link><Link to="/about" onClick={() => setMenuOpen(false)}>About</Link><Link to="/pricing" onClick={() => setMenuOpen(false)}>Project</Link>
          <Link className="nav-cta" to="/app" onClick={() => setMenuOpen(false)}>Open the tool <ArrowUpRight size={15}/></Link>
        </nav></>}
    </header>}
    <div className="route-stage">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={location.pathname} className="route-page" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0, transition: { duration: .32, ease: 'easeOut' } }} exit={{ opacity: 0, y: -8, transition: { duration: .18 } }}>
          <motion.div className="page-curtain" aria-hidden="true" initial={{ scaleY: 1 }} animate={{ scaleY: 0, transition: { duration: .36, ease: [0.76, 0, 0.24, 1] } }} exit={{ scaleY: 1, transition: { duration: .28, ease: [0.76, 0, 0.24, 1] } }} />
          <Outlet />
        </motion.div>
      </AnimatePresence>
    </div>
    {!dashboard && <footer className={`site-footer${landing ? ' landing-footer' : ''}`}>
      {landing ? <a className="landing-github" href="https://github.com/sarthakk-10/santathon-initial" target="_blank" rel="noreferrer"><Code2 size={15} strokeWidth={1.6}/> Open source on GitHub <ArrowUpRight size={13}/></a> : <>
        <Link className="site-brand" to="/"><span><Satellite size={17} strokeWidth={1.5}/></span>FloodLens</Link>
        <p>Experimental satellite flood mapping. Estimates need careful review.</p>
        <div><Link to="/scenes">Scenes</Link><Link to="/contact">Contact</Link><Link to="/app">Open tool</Link></div>
      </>}
    </footer>}
    {!dashboard && !landing && <span className="cursor-aura" aria-hidden="true"/>}
  </div>
}
