import { useEffect, useRef, useState } from 'react'
import Globe from 'react-globe.gl'
import type { GlobeMethods } from 'react-globe.gl'
import * as THREE from 'three'
import type { LocationRecord } from '../../data/locationTypes'
import type { ExperiencePhase } from '../../store/locationStore'

interface Props {
  locations: LocationRecord[]
  selectedId: string
  highlightedId: string | null
  phase: ExperiencePhase
  onSelect: (location: LocationRecord) => void
  onHover: (location: LocationRecord | null) => void
}

function scoreColor(score: number) {
  return score < 30 ? '#4fb3da' : score < 60 ? '#2ccee0' : '#f0a86c'
}

export default function GlobeCanvas({ locations, selectedId, highlightedId, phase, onSelect, onHover }: Props) {
  const globe = useRef<GlobeMethods | undefined>(undefined)
  const host = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 720, height: 600 })
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const starfieldAdded = useRef(false)

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const updateMotion = () => setReducedMotion(query.matches)
    query.addEventListener('change', updateMotion)
    return () => query.removeEventListener('change', updateMotion)
  }, [])

  useEffect(() => {
    if (!globe.current) return
    globe.current.controls().autoRotate = !reducedMotion && phase === 'GLOBE'
    if (phase === 'DETAIL') globe.current.pauseAnimation()
    else globe.current.resumeAnimation()
  }, [phase, reducedMotion])

  useEffect(() => {
    const visibility = () => {
      if (!globe.current) return
      if (document.hidden) globe.current.pauseAnimation()
      else globe.current.resumeAnimation()
    }
    document.addEventListener('visibilitychange', visibility)
    return () => document.removeEventListener('visibilitychange', visibility)
  }, [])

  useEffect(() => {
    if (!host.current) return
    const observer = new ResizeObserver(entries => {
      const box = entries[0]?.contentRect
      if (box) setSize({ width: Math.max(300, Math.floor(box.width)), height: Math.max(330, Math.floor(box.height)) })
    })
    observer.observe(host.current)
    return () => observer.disconnect()
  }, [])

  function ready() {
    if (!globe.current) return
    const renderer = globe.current.renderer()
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
    globe.current.controls().autoRotate = !reducedMotion && phase === 'GLOBE'
    globe.current.controls().autoRotateSpeed = 0.25
    globe.current.pointOfView({ lat: 16, lng: 50, altitude: 2.35 }, 0)
    if (starfieldAdded.current) return
    starfieldAdded.current = true
    const count = 1000
    const positions = new Float32Array(count * 3)
    for (let i = 0; i < count; i += 1) {
      const radius = 420 + Math.random() * 160
      const theta = Math.random() * Math.PI * 2
      const phi = Math.acos(2 * Math.random() - 1)
      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta)
      positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta)
      positions[i * 3 + 2] = radius * Math.cos(phi)
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    const stars = new THREE.Points(geometry, new THREE.PointsMaterial({ color: '#b8e9fa', size: 0.65, transparent: true, opacity: 0.72 }))
    globe.current.scene().add(stars)
  }

  const arcs = locations.slice(1).map(location => ({
    startLat: locations[0]?.lat ?? 0, startLng: locations[0]?.lng ?? 0,
    endLat: location.lat, endLng: location.lng,
    color: `${scoreColor(location.impact_score)}48`,
  }))

  return <div ref={host} className={`globe-canvas${phase === 'DETAIL' ? ' globe-canvas-detail' : ''}`}>
    <Globe ref={globe}
      width={size.width} height={size.height}
      backgroundColor="rgba(0,0,0,0)"
      backgroundImageUrl={null}
      globeImageUrl="https://unpkg.com/three-globe/example/img/earth-night.jpg"
      showAtmosphere atmosphereColor="#4fb3da" atmosphereAltitude={0.18}
      showGraticules globeCurvatureResolution={3}
      pointsData={locations}
      pointLat={(point: object) => (point as LocationRecord).lat}
      pointLng={(point: object) => (point as LocationRecord).lng}
      pointAltitude={(point: object) => (point as LocationRecord).id === selectedId ? 0.035 : 0.018}
      pointRadius={(point: object) => (point as LocationRecord).id === highlightedId ? 0.32 : 0.2}
      pointColor={(point: object) => scoreColor((point as LocationRecord).impact_score)}
      pointLabel={(point: object) => { const item = point as LocationRecord; return `<div class="globe-tooltip"><b>${item.name}</b><span>${item.new_water_km2.toFixed(1)} km² estimated water</span>${item.placeholder ? '<small>Synthetic placeholder</small>' : ''}</div>` }}
      onPointClick={(point: object) => onSelect(point as LocationRecord)}
      onPointHover={(point: object | null) => {
        const location = point ? point as LocationRecord : null
        onHover(location)
        if (globe.current) globe.current.controls().autoRotate = !location && phase === 'GLOBE' && !reducedMotion
      }}
      ringsData={reducedMotion ? [] : locations.filter(item => item.id === selectedId || item.id === highlightedId)}
      ringLat={(point: object) => (point as LocationRecord).lat}
      ringLng={(point: object) => (point as LocationRecord).lng}
      ringColor={(point: object) => scoreColor((point as LocationRecord).impact_score)}
      ringMaxRadius={2.1} ringPropagationSpeed={1.5} ringRepeatPeriod={1100}
      arcsData={reducedMotion ? [] : arcs} arcStartLat="startLat" arcStartLng="startLng" arcEndLat="endLat" arcEndLng="endLng"
      arcColor={(arc: object) => (arc as { color: string }).color} arcDashLength={0.2} arcDashGap={0.75} arcDashAnimateTime={7600}
      onGlobeReady={ready} showPointerCursor
    />
  </div>
}
