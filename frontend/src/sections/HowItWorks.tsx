import AnimatedContent from '../components/reactbits/AnimatedContent'
import FoldText from '../components/reactbits/FoldText'

const steps = [
  { number: '01', title: 'Choose two views of one place', body: 'Open a scene pair or add before-and-after images that cover the same area.' },
  { number: '02', title: 'Map water in each view', body: 'FloodLens estimates water in both images, then compares the masks to find water appearing in the later scene.' },
  { number: '03', title: 'Explore the change', body: 'Inspect the new-water overlay beside land-cover and uncertainty layers, and compare them with the source imagery.' },
]

export default function HowItWorks() {
  return <section className="fl-how fl-section" id="how-it-works" aria-labelledby="how-title">
    <AnimatedContent className="fl-how-heading" distance={22} blur={3} duration={.75} threshold={.2}>
      <p className="fl-eyebrow">A SIMPLE WORKFLOW</p>
      <h2 id="how-title"><FoldText text={'From two scenes\nto a clearer view.'} foldStyle="paper" splitBy="line" hinge="top" trigger="scroll" foldAngle={82} duration={.62} stagger={.06} staggerFrom="start" ease="power3.out" perspective={950} creaseShading={.32} fontWeight={300} /></h2>
      <p className="fl-how-intro">One place, two points in time. FloodLens turns the pair into map layers that make the change easier to explore.</p>
    </AnimatedContent>
    <AnimatedContent className="fl-how-steps" distance={18} blur={2} duration={.65} stagger={.1} threshold={.18}>
      {steps.map(({ number, title, body }) => <article className="fl-step" key={number}>
      <span className="fl-step-number">{number}</span><div><h3>{title}</h3><p>{body}</p></div>
    </article>)}
    </AnimatedContent>
  </section>
}
