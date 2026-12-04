import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import SideRays from '../components/reactbits/SideRays'
import GradientText from '../components/reactbits/GradientText'

gsap.registerPlugin(ScrollTrigger)

export default function Hero() {
  const [image, setImage] = useState('/hero.jpg')
  const reduced = useReducedMotion()
  const heroImage = useRef<HTMLImageElement>(null)
  useEffect(() => {
    if (reduced || !heroImage.current) return
    const tween = gsap.to(heroImage.current, { yPercent: 14, ease: 'none', scrollTrigger: { trigger: '#top', start: 'top top', end: 'bottom top', scrub: true } })
    return () => { tween.scrollTrigger?.kill(); tween.kill() }
  }, [reduced])
  const fallback = (current: string) => {
    setImage(current === '/hero.jpg' ? '/hero.webp' : '/samples/kerala-after.jpg')
  }
  return <section className="fl-hero" id="top" aria-labelledby="hero-title">
    <motion.div className="fl-hero-image" aria-hidden="true" initial={{ scale: reduced ? 1 : 1.07 }} animate={{ scale: 1 }} transition={{ duration: 1.8, ease: [0.22, 1, 0.36, 1] }}>
      <img ref={heroImage} src={image} alt="" fetchPriority="high" onError={() => fallback(image)} />
    </motion.div>
    {!reduced && <SideRays className="fl-hero-rays" rayColor1="#4FB3DA" rayColor2="#1786B4" blend={0.62} origin="top-right" speed={0.45} intensity={0.62} spread={1.25} density={3.5} sharpness={0.34} falloff={1.8} glow={0.24} saturation={0.72} dust={0} followMouse={false} intro opacity={0.3} maxDevicePixelRatio={1.2} />}
    <div className="fl-hero-shade" aria-hidden="true" />
    <div className="fl-hero-haze" aria-hidden="true" />
    <div className="fl-hero-content">
      <motion.p className="fl-eyebrow" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .35, duration: .7 }}>SATELLITE FLOOD MAPPING</motion.p>
      <h1 id="hero-title"><span className="fl-title-line"><motion.span initial={{ opacity: 0, filter: 'blur(9px)', y: 14 }} animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }} transition={{ delay: .45, duration: .9, ease: [0.22, 1, 0.36, 1] }}>See where the</motion.span>{' '}<motion.strong initial={{ opacity: 0, filter: 'blur(9px)', y: 14 }} animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }} transition={{ delay: .58, duration: .9, ease: [0.22, 1, 0.36, 1] }}><GradientText colors={['#E1F2FA', '#4FB3DA', '#98D5EE']} animationSpeed={11} variant="flow" direction="horizontal" scale={2.3} yoyo glow={.12} pauseOnHover>{'water'}</GradientText></motion.strong><motion.span initial={{ opacity: 0, filter: 'blur(9px)', y: 14 }} animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }} transition={{ delay: .66, duration: .9, ease: [0.22, 1, 0.36, 1] }}> went.</motion.span></span><span className="fl-title-line"><motion.span initial={{ opacity: 0, filter: 'blur(9px)', y: 14 }} animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }} transition={{ delay: .75, duration: .9, ease: [0.22, 1, 0.36, 1] }}>Measure what it</motion.span>{' '}<motion.strong initial={{ opacity: 0, filter: 'blur(9px)', y: 14 }} animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }} transition={{ delay: .87, duration: .9, ease: [0.22, 1, 0.36, 1] }}>reached.</motion.strong></span></h1>
      <motion.p className="fl-hero-lede" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.02, duration: .75 }}>Compare before-and-after satellite images. Explore estimated new water and the land types it may have reached.</motion.p>
      <motion.div className="fl-hero-actions" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.12, duration: .7 }}>
        <Link className="fl-button fl-button-light" to="/app">Launch FloodLens <ArrowUpRight size={16} strokeWidth={1.7}/></Link>
        <a className="fl-text-link" href="#how-it-works">See how it works <ArrowDown size={14} strokeWidth={1.6}/></a>
      </motion.div>
      <motion.p className="fl-hero-note" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.35, duration: .8 }}>A research prototype · Free to explore</motion.p>
    </div>
    <a className="fl-scroll-cue" href="#context" aria-label="Scroll to learn more"><span />SCROLL TO EXPLORE</a>
  </section>
}
