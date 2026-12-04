import { useState, type PointerEvent } from 'react'
import { MoveHorizontal } from 'lucide-react'
import { motion } from 'motion/react'

export default function Showcase() {
  const [position, setPosition] = useState(52)
  function update(event: PointerEvent<HTMLDivElement>) {
    if (event.buttons === 0 && event.type === 'pointermove') return
    const rect = event.currentTarget.getBoundingClientRect()
    setPosition(Math.max(0, Math.min(100, (event.clientX - rect.left) / rect.width * 100)))
  }
  return <section className="fl-showcase fl-section" id="showcase">
    <motion.div className="fl-showcase-heading" initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: .75 }}>
      <div><p className="fl-eyebrow">IMAGE PAIR PREVIEW</p><h2>Look closer at<br/>what changed.</h2></div>
      <p>Drag the divider to compare a Kerala demonstration pair. The imagery is a sample preview, not a verified flood boundary.</p>
    </motion.div>
    <motion.div className="fl-compare" initial={{ opacity: 0, scale: .985 }} whileInView={{ opacity: 1, scale: 1 }} viewport={{ once: true, margin: '-50px' }} transition={{ duration: .8 }} onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); update(event) }} onPointerMove={update}>
      <img className="fl-compare-after" src="/samples/kerala-after.jpg" alt="After image from the Kerala demonstration pair" loading="lazy" />
      <img className="fl-compare-before" src="/samples/kerala-before.jpg" alt="Before image from the Kerala demonstration pair" loading="lazy" style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }} />
      <span className="fl-image-chip fl-before-chip">BEFORE</span><span className="fl-image-chip fl-after-chip">AFTER</span>
      <div className="fl-compare-rule" style={{ left: `${position}%` }} aria-hidden="true"><span><MoveHorizontal size={17}/></span></div>
      <input className="fl-compare-range" type="range" min="0" max="100" value={position} onChange={event => setPosition(event.currentTarget.valueAsNumber)} aria-label="Compare before and after satellite images" />
    </motion.div>
    <div className="fl-showcase-caption"><span>Alappuzha / Kuttanad, Kerala</span><span>False-color optical · 120 m per pixel</span></div>
  </section>
}
