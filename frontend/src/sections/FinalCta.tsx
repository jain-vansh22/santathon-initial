import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { motion } from 'motion/react'

export default function FinalCta() {
  return <section className="fl-final-cta" aria-labelledby="final-cta-title">
    <div className="fl-final-image" aria-hidden="true" />
    <motion.div className="fl-final-content" initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: .8 }}>
      <p className="fl-eyebrow">START WITH A SCENE</p><h2 id="final-cta-title">Start with<br/>two images.</h2><Link className="fl-button fl-button-light" to="/app">Launch FloodLens <ArrowUpRight size={16}/></Link>
    </motion.div>
  </section>
}
