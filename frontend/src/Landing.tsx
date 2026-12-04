import { useEffect } from 'react'
import Grainient from './components/reactbits/Grainient'
import Hero from './sections/Hero'
import HowItWorks from './sections/HowItWorks'
import AnalysisLayers from './sections/AnalysisLayers'
import TechStack from './sections/TechStack'
import './Landing.css'

export default function Landing() {
  useEffect(() => {
    document.title = 'FloodLens — Read the water. See what changed.'
    const description = document.querySelector<HTMLMetaElement>('meta[name="description"]')
    description?.setAttribute('content', 'FloodLens helps you compare satellite images and explore experimental floodwater estimates.')
    return () => { document.title = 'FloodLens — Satellite flood mapping' }
  }, [])
  return <main className="flood-landing">
    <Hero />
    <div className="fl-ambient-panel">
      <Grainient
        className="fl-grainient"
        colors={['#0a0d16', '#111623', '#6f9bb8']}
        type="linear"
        angle={24}
        bands={2}
        speed={0.12}
        flow={0.35}
        scale={1.15}
        softness={0.92}
        silk={0.04}
        grainAmount={0.025}
        grainSize={1.2}
        grainAnimated={false}
        contrast={0.82}
        saturation={0.42}
        interactive={false}
        clickSwirl={false}
        intro
        dpr={1.5}
        aria-hidden="true"
      />
      <div className="fl-ambient-content">
        <HowItWorks />
        <AnalysisLayers />
        <TechStack />
      </div>
    </div>
  </main>
}
