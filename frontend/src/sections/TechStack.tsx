import { motion } from 'motion/react'
import { SiFastapi, SiMaplibre, SiPytorch, SiReact, SiTypescript, SiVite } from 'react-icons/si'
import LogoLoop from '../components/reactbits/LogoLoop'

const logos = [
  { title: 'React', ariaLabel: 'React', node: <SiReact /> },
  { title: 'TypeScript', ariaLabel: 'TypeScript', node: <SiTypescript /> },
  { title: 'Vite', ariaLabel: 'Vite', node: <SiVite /> },
  { title: 'MapLibre', ariaLabel: 'MapLibre GL', node: <SiMaplibre /> },
  { title: 'FastAPI', ariaLabel: 'FastAPI', node: <SiFastapi /> },
  { title: 'PyTorch', ariaLabel: 'PyTorch', node: <SiPytorch /> },
]

export default function TechStack() {
  return <section className="fl-stack-section" aria-labelledby="stack-title">
    <motion.div className="fl-stack-heading" initial={{ opacity: 0, y: 15 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-40px' }} transition={{ duration: .65 }}>
      <p className="fl-eyebrow">BUILT WITH OPEN TOOLS</p>
      <h2 id="stack-title">The tools behind FloodLens.</h2>
      <p>Interface, maps, and image analysis, built with open source tools.</p>
    </motion.div>
    <motion.div className="fl-stack-loop-wrap" initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }} transition={{ duration: .7, delay: .12 }}>
      <LogoLoop
        logos={logos}
        speed={27}
        direction="left"
        logoHeight={22}
        gap={0}
        hoverSpeed={0}
        muted={0}
        fadeOut
        fadeOutWidth={0.08}
        scaleOnHover
        labels="inline"
        intro
        ariaLabel="Technology used by FloodLens"
      />
    </motion.div>
  </section>
}
