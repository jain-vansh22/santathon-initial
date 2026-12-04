import { ArrowUpRight, ChartNoAxesColumnIncreasing, Map, ScanLine, TextSearch } from 'lucide-react'
import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import SpotlightCard from '../components/reactbits/SpotlightCard'
import CountUp from '../components/reactbits/CountUp'

const cards = [
  { icon: ScanLine, index: '01', title: 'Estimated new water', text: 'Compare predicted water masks and review the estimated change across a scene.' },
  { icon: ChartNoAxesColumnIncreasing, index: '02', title: 'Land-type context', text: 'See how the estimated water overlaps broad land-cover classes.' },
  { icon: Map, index: '03', title: 'Layered map view', text: 'Switch between estimated water, context layers, and uncertainty where available.' },
  { icon: TextSearch, index: '04', title: 'A readable summary', text: 'Get a short explanation of the analysis, its inputs, and its limitations.' },
]

export default function Features() {
  return <section className="fl-features fl-section" id="features">
    <motion.div className="fl-section-intro" initial={{ opacity: 0, y: 20, filter: 'blur(6px)' }} whileInView={{ opacity: 1, y: 0, filter: 'blur(0px)' }} viewport={{ once: true }} transition={{ duration: .8 }}>
      <p className="fl-eyebrow">WHAT YOU CAN EXPLORE</p><h2>Useful detail.<br/>Clear limits.</h2><p className="fl-intro-copy">Each result is an estimate. The interface keeps the imagery and method close so you can judge it for yourself.</p>
      <div className="fl-input-stat"><strong><CountUp value={2}/></strong><span>images make a comparison pair</span></div>
    </motion.div>
    <div className="fl-feature-grid">{cards.map(({ icon: Icon, index, title, text }, i) => <motion.div key={index} initial={{ opacity: 0, y: 24, filter: 'blur(7px)' }} whileInView={{ opacity: 1, y: 0, filter: 'blur(0px)' }} viewport={{ once: true, margin: '-45px' }} transition={{ delay: i * .08, duration: .72 }}>
      <SpotlightCard className="fl-feature-card"><div className="fl-feature-top"><Icon size={20} strokeWidth={1.4}/><span>{index}</span></div><h3>{title}</h3><p>{text}</p></SpotlightCard>
    </motion.div>)}</div>
    <div className="fl-feature-foot"><span>Begin with a sample image pair or bring your own.</span><Link className="fl-inline-link" to="/app">Open the analysis tool <ArrowUpRight size={15}/></Link></div>
  </section>
}
