import { motion } from 'motion/react'

const limits = [
  ['Model scope', 'The current model estimates surface water from supported optical imagery. A paired comparison is an experimental change estimate.'],
  ['Input quality', 'Clouds, image alignment, color processing, and scale can change what the model sees. RGB uploads use an approximation.'],
  ['Impact score', 'Land overlap and impact summaries are heuristic context, not a validated risk rating or emergency alert.'],
]

export default function Method() {
  return <section className="fl-method fl-section" id="method">
    <motion.div className="fl-method-heading" initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: .75 }}><p className="fl-eyebrow">METHOD & LIMITS</p><h2>Built to be read<br/>with care.</h2></motion.div>
    <div className="fl-limit-grid">{limits.map(([title, text], i) => <motion.article key={title} initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * .1, duration: .7 }}><span>0{i + 1}</span><h3>{title}</h3><p>{text}</p></motion.article>)}</div>
    <p className="fl-method-note">FloodLens is a research prototype. Do not use its estimates alone to make safety, rescue, or property decisions.</p>
  </section>
}
