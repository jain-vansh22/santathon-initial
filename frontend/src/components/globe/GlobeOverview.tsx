import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useDragControls } from 'motion/react'
import { ArrowLeft, ArrowRight, BarChart3, ChevronDown, CircleHelp, Download, Globe2, GripHorizontal, LoaderCircle, Map, MapPin, Satellite, Waves, X } from 'lucide-react'
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import locationsData from '../../data/locations.json'
import type { LocationRecord } from '../../data/locationTypes'
import { useFlyTo, type GlobeControls } from '../../hooks/useFlyTo'
import { useLocationStore } from '../../store/locationStore'
import type { AnalysisResult } from '../../types'
import CountUp from '../reactbits/CountUp'
import ShinyText from '../reactbits/ShinyText'
import SplitText from '../reactbits/SplitText'
import SpotlightCard from '../reactbits/SpotlightCard'
import Aurora from '../reactbits/Aurora'
import './GlobeOverview.css'

const GlobeCanvas = lazy(() => import('./GlobeCanvas'))
const RegionMap = lazy(() => import('../map/RegionMap'))
const ChipCompare = lazy(() => import('../map/ChipCompare'))
const locations = locationsData as LocationRecord[]

interface Props {
  result: AnalysisResult
  busy: boolean
  onAnalyze: () => void
  onAnalyzePreset: (id: string) => void
  onExport: () => void
}

function scoreLabel(score: number) {
  if (score < 25) return 'Low impact'
  if (score < 50) return 'Moderate impact'
  if (score < 75) return 'High impact'
  return 'Very high impact'
}

function readLocation(location: LocationRecord, result: AnalysisResult): LocationRecord {
  if (location.placeholder || (result.preset_id !== location.id && !(result.preset_id === null && location.id === 'upload'))) return location
  const stats = result.stats
  return {
    ...location,
    resolution_m: result.meters_per_pixel,
    sensor: result.imagery_mode_used === 'false_color' ? 'False-Color Optical' : 'True-Color Optical',
    new_water_km2: stats.total_flooded_km2,
    scene_share_pct: stats.flooded_percentage,
    cloud_pct: stats.cloud_obscured_percentage,
    affected_built_cropland_km2: stats.impact_breakdown.filter(item => /urban|cropland|agriculture/i.test(item.class_name)).reduce((sum, item) => sum + item.flooded_km2, 0),
    impact_score: stats.rescue_priority_score,
    impact_label: scoreLabel(stats.rescue_priority_score),
    land_type_breakdown: stats.impact_breakdown.map(item => ({ class: item.class_name, km2: item.flooded_km2, color: item.color_hex })),
    summary: result.warnings?.[0] ?? `An experimental ${result.engines?.flood.name ?? 'flood estimation'} result for the ${result.name} demonstration scene. Review the paired imagery and model caveats before drawing conclusions.`,
  }
}

function GlobeLoading() {
  return <div className="globe-loading" role="status"><span className="globe-loading-orbit"><i/></span><span>Preparing Earth view…</span></div>
}

function Metric({ label, value, suffix, decimals = 1, note }: { label: string; value: number; suffix: string; decimals?: number; note: string }) {
  return <SpotlightCard className="globe-metric"><span className="globe-metric-label">{label}</span><strong className="globe-metric-value"><CountUp value={value} decimals={decimals}/><small>{suffix}</small></strong><span className="globe-metric-note">{note}</span></SpotlightCard>
}

export default function GlobeOverview({ result, busy, onAnalyze, onAnalyzePreset, onExport }: Props) {
  const globe = useRef<GlobeControls | undefined>(undefined)
  const phase = useLocationStore(state => state.phase)
  const selectedId = useLocationStore(state => state.selectedId)
  const setSelectedId = useLocationStore(state => state.setSelectedId)
  const backToGlobe = useLocationStore(state => state.backToGlobe)
  const flyTo = useFlyTo(globe)
  const dragControls = useDragControls()
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [dismissedWarning, setDismissedWarning] = useState(false)
  const [detailTab, setDetailTab] = useState<'review' | 'location'>('review')
  const [streamed, setStreamed] = useState({ id: '', text: '' })
  const [howOpen, setHowOpen] = useState(false)
  const isUpload = result.preset_id === null
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const activeBase = useMemo(() => isUpload
    ? { ...locations[0], id: 'upload', name: result.name, region: 'Uploaded image pair', country: 'Location unknown', location_precision: 'no location metadata' }
    : locations.find(location => location.id === selectedId) ?? locations[0], [isUpload, result.name, selectedId])
  const active = useMemo(() => readLocation(activeBase, result), [activeBase, result])
  const visibleSummary = phase === 'DETAIL' && prefersReducedMotion ? active.summary : streamed.id === active.id ? streamed.text : ''
  const selectedIsLive = !active.placeholder && (result.preset_id === active.id || isUpload)
  const classItems = active.land_type_breakdown
  const related = locations.filter(item => item.id !== active.id)
  const liveSamples = locations.filter(item => !item.placeholder)
  const syntheticCount = locations.length - liveSamples.length
  const showWarning = selectedIsLive && !dismissedWarning && Boolean(result.warnings?.length)

  useEffect(() => { if (isUpload) setSelectedId('upload') }, [isUpload, setSelectedId])
  useEffect(() => { if (result.preset_id) setSelectedId(result.preset_id) }, [result.preset_id, setSelectedId])
  useEffect(() => () => backToGlobe(), [backToGlobe])

  const reviewLocation = useCallback((location: LocationRecord) => {
    setSelectedId(location.id)
    setDetailTab('review')
    if (!location.placeholder && result.preset_id !== location.id) onAnalyzePreset(location.id)
    flyTo(location)
  }, [flyTo, onAnalyzePreset, result.preset_id, setSelectedId])

  const pickOnMap = useCallback((location: LocationRecord) => {
    setSelectedId(location.id)
    if (!location.placeholder && result.preset_id !== location.id) onAnalyzePreset(location.id)
  }, [onAnalyzePreset, result.preset_id, setSelectedId])

  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && phase !== 'GLOBE') { backToGlobe(); return }
      if (phase === 'GLOBE' || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return
      const index = locations.findIndex(location => location.id === selectedId)
      const next = locations[(index + (event.key === 'ArrowRight' ? 1 : -1) + locations.length) % locations.length]
      event.preventDefault()
      reviewLocation(next)
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  }, [backToGlobe, phase, reviewLocation, selectedId])

  useEffect(() => {
    if (phase === 'GLOBE') {
      globe.current?.pointOfView({ lat: 16, lng: 50, altitude: 2.35 }, 850)
      return
    }
    if (phase === 'FLYING') return
    if (prefersReducedMotion) return
    let index = 0
    const timer = window.setInterval(() => {
      index = Math.min(active.summary.length, index + 3)
      setStreamed({ id: active.id, text: active.summary.slice(0, index) })
      if (index >= active.summary.length) window.clearInterval(timer)
    }, 18)
    return () => window.clearInterval(timer)
  }, [active.id, active.summary, phase, prefersReducedMotion])

  function chooseAdjacent(location: LocationRecord) {
    reviewLocation(location)
  }

  const showGlobe = phase !== 'DETAIL'
  return <section className={`globe-experience phase-${phase.toLowerCase()}`} aria-label="FloodLens scene explorer">
    <Aurora/>
    <header className="globe-topbar">
      <div className="globe-brand"><span><Satellite size={19}/></span><div><b>FLOODLENS</b><small>SCENE EXPLORER</small></div></div>
      <div className="globe-global-metrics"><div><span>SCENE CURRENTLY OPEN</span><strong>{result.name}</strong></div><div><span>ESTIMATED NEW WATER</span><strong><CountUp value={result.stats.total_flooded_km2} decimals={2}/> km²</strong></div><div><span>IMAGE SAMPLES</span><strong>{liveSamples.length} <i>·</i> {syntheticCount} synthetic points</strong></div></div>
      <button className="globe-exit" type="button" onClick={onAnalyze}><Map size={16}/> Choose images</button>
    </header>

    <div className="globe-honesty-strip"><CircleHelp size={14}/><span>The marker set includes <b>9 synthetic placeholders</b> for exploration. Only loaded FloodLens image samples show model-derived results.</span></div>

    <div className="globe-scene">
      <AnimatePresence mode="wait">
        {showGlobe && <motion.aside key="list" className="globe-location-panel" initial={{ x: -22, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -30, opacity: 0 }}>
          <div className="globe-list-heading"><span className="globe-kicker">SCENE LOCATIONS</span><span className="globe-list-count">{locations.length}</span></div>
          <p className="globe-list-hint">Choose an image sample or a clearly marked placeholder.</p>
          <div className="globe-location-list" role="list">
            {locations.map((location, index) => <button key={location.id} type="button" role="listitem" className={`globe-location-item${location.id === selectedId ? ' selected' : ''}${location.id === hoveredId ? ' hover' : ''}`} onPointerEnter={() => setHoveredId(location.id)} onPointerLeave={() => setHoveredId(null)} onFocus={() => setHoveredId(location.id)} onBlur={() => setHoveredId(null)} onClick={() => reviewLocation(location)}>
              <span className={`globe-location-dot${location.placeholder ? ' placeholder' : ''}`} style={{ '--dot-color': location.placeholder ? '#e7ac77' : '#4fb3da' } as React.CSSProperties}>{String(index + 1).padStart(2, '0')}</span>
              <span className="globe-location-copy"><strong>{location.name}</strong><small>{location.region}</small></span>
              <span className="globe-location-value">{location.placeholder ? 'sample point' : location.id === result.preset_id ? `${result.stats.total_flooded_km2.toFixed(1)} km²` : 'image sample'}<small>{location.placeholder ? 'SYNTHETIC' : 'IMAGE DATA'}</small></span>
            </button>)}
          </div>
          <div className="globe-impact-key"><span><i className="key-low"/>Lower</span><span><i className="key-mid"/>Moderate</span><span><i className="key-high"/>Higher</span></div>
        </motion.aside>}
      </AnimatePresence>

      <div className={`globe-stage${phase === 'FLYING' ? ' globe-stage-flying' : ''}`}>
        <div className="globe-vignette"/>
        <Suspense fallback={<GlobeLoading/>}><GlobeCanvas locations={locations} selectedId={selectedId} highlightedId={hoveredId} phase={phase} onSelect={reviewLocation} onHover={location => {
          setHoveredId(location?.id ?? null)
          if (globe.current) globe.current.controls().autoRotate = !location && phase === 'GLOBE' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
        }}/></Suspense>
        <div className="globe-hint"><span className="globe-hint-pulse"/><ShinyText>{phase === 'FLYING' ? 'FLYING TO SCENE' : 'SELECT A LOCATION TO INSPECT'}</ShinyText></div>
      </div>

      <AnimatePresence>
        {phase === 'DETAIL' && <motion.aside className="globe-detail-panel" drag="y" dragListener={false} dragControls={dragControls} dragConstraints={{ top: 0, bottom: 190 }} dragElastic={{ top: 0, bottom: .32 }} onDragEnd={(_event, info) => { if (info.offset.y > 120) backToGlobe() }} initial={{ x: 64, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 54, opacity: 0 }} transition={{ duration: .42, ease: 'easeOut' }}>
          <button type="button" className="detail-sheet-handle" aria-label="Drag down to return to globe" onPointerDown={event => dragControls.start(event)}><GripHorizontal size={20}/></button>
          <div className="detail-panel-top"><div><span className="globe-kicker">SCENE REVIEW · {active.placeholder ? 'SYNTHETIC' : active.location_precision.toUpperCase()}</span><SplitText as="h2" text={active.name} className="globe-detail-title"/><p className="globe-detail-loc"><MapPin size={13}/>{active.region}, {active.country}<span>·</span>{active.date ?? 'Date unavailable'}</p></div><button className="detail-close" aria-label="Back to globe" onClick={backToGlobe}><X size={17}/></button></div>
          <div className="detail-sensor-row"><span><Satellite size={13}/>{selectedIsLive ? result.imagery_mode_used.replaceAll('_', ' ') : active.sensor}</span><span>{selectedIsLive ? result.meters_per_pixel : active.resolution_m} m / px</span><span>{busy ? <><LoaderCircle className="spin" size={13}/> Updating result</> : 'EXPERIMENTAL'}</span></div>
          {active.placeholder && <div className="placeholder-banner" role="note"><CircleHelp size={16}/><span><b>Placeholder data only.</b> The values, coordinates, and polygon below are synthetic examples, not a real event or FloodLens model result.</span></div>}
          {showWarning && <motion.div className="globe-warning" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} role="status"><div><strong>Read with care</strong>{result.warnings?.map(warning => <p key={warning}>{warning}</p>)}</div><button aria-label="Dismiss warning" onClick={() => setDismissedWarning(true)}><X size={15}/></button></motion.div>}
          <div className="detail-tabs" role="tablist" aria-label="Location views"><button role="tab" aria-selected={detailTab === 'review'} onClick={() => setDetailTab('review')}><BarChart3 size={14}/>Review</button><button role="tab" aria-selected={detailTab === 'location'} onClick={() => setDetailTab('location')}><Map size={14}/>Regional map</button></div>
          <div className="detail-panel-content">
            {detailTab === 'review' ? <>
              {!selectedIsLive && !active.placeholder ? <div className="detail-empty analysis-pending" role="status">{busy ? 'The image analysis is running. Its results will appear here when ready.' : 'No analysis is loaded for this image sample yet.'}{!busy && <button className="pending-retry" onClick={() => onAnalyzePreset(active.id)}>Run this sample</button>}</div> : <>
              <div className="detail-kpi-grid">
                <Metric label="ESTIMATED NEW WATER" value={active.new_water_km2} suffix=" km²" note="Water marked in this scene"/>
                <Metric label="SHARE OF SCENE" value={active.scene_share_pct} suffix="%" note="Estimated scene area"/>
                <Metric label="CLOUD COVERED" value={active.cloud_pct} suffix="%" note="Surface hidden from view"/>
                <Metric label="HOMES AND FIELDS" value={active.affected_built_cropland_km2} suffix=" km²" note="Estimated built-up or cropland"/>
              </div>
              <div className="detail-score-row"><div className="impact-gauge" style={{ '--score': `${active.impact_score}%` } as React.CSSProperties}><div><strong><CountUp value={active.impact_score} decimals={0}/></strong><span>/100</span></div></div><div><span className="globe-kicker">IMPACT SCORE · {active.impact_label.toUpperCase()}</span><p>Impact score is a heuristic, not a validated risk rating.</p></div></div>
              <section className="land-breakdown"><div className="detail-section-title"><div><span className="globe-kicker">FLOOD ESTIMATE</span><h3>Where water was detected</h3></div><Waves size={17}/></div>
                {classItems.length ? <div className="detail-land-chart" role="img" aria-label="Estimated flooded area by land type, in square kilometres"><ResponsiveContainer width="100%" height={Math.max(105, classItems.length * 31)}><BarChart data={classItems} layout="vertical" margin={{ top: 2, right: 12, bottom: 0, left: 0 }}><XAxis type="number" hide domain={[0, 'dataMax']}/><YAxis type="category" dataKey="class" width={116} tick={{ fill: '#accbd7', fontSize: 9 }} tickLine={false} axisLine={false}/><Tooltip cursor={{ fill: '#4fb3da14' }} contentStyle={{ background: '#061a26', border: '1px solid #0f5e83', color: '#e1f2fa', fontSize: 10 }} formatter={value => [`${Number(value).toFixed(2)} km² · ${active.new_water_km2 > 0 ? (Number(value) / active.new_water_km2 * 100).toFixed(1) : '0.0'}%`, 'Estimated area']}/><Bar dataKey="km2" radius={[0, 3, 3, 0]} maxBarSize={14} isAnimationActive animationDuration={700}>{classItems.map(item => <Cell key={item.class} fill={item.color}/>)}</Bar></BarChart></ResponsiveContainer></div> : <p className="detail-empty">Run this image sample to see land types in its analysis.</p>}
              </section>
              <section className="summary-stream"><span className="globe-kicker">SCENE SUMMARY</span><p>{visibleSummary}<i aria-hidden="true"/></p></section>
              {selectedIsLive && <details className="how-made" open={howOpen} onToggle={event => setHowOpen(event.currentTarget.open)}><summary>How this was made <ChevronDown size={15}/></summary><div><p><b>Flood model</b> {result.engines?.flood.name ?? 'Rules baseline'}</p><p><b>Land classes</b> {result.engines?.landuse?.name ?? 'Rule-based estimate'}</p><p><b>Processing time</b> {result.stats.inference_time_sec.toFixed(2)} seconds</p><p><b>Model id</b> {result.engines?.flood.checkpoint_id ?? 'Not available'}</p></div></details>}
              {selectedIsLive && !isUpload && <div className="chip-compare-section"><div className="detail-section-title"><div><span className="globe-kicker">IMAGE COMPARISON</span><h3>Before and after</h3></div></div><Suspense fallback={<GlobeLoading/>}><ChipCompare result={result} location={active}/></Suspense></div>}
              </>}
            </> : isUpload ? <div className="detail-empty">This upload has no location coordinates. Its results are available in the Review tab, and no map marker can be placed for it.</div> : <div className="regional-tab"><div className="detail-section-title"><div><span className="globe-kicker">LOCATION CONTEXT</span><h3>Approximate regional view</h3></div><MapPin size={16}/></div><p className="map-context-note">The satellite map gives regional context only. Source chips do not include georeferenced bounds, so markers show an approximate region center. Synthetic shapes are illustrative.</p><Suspense fallback={<GlobeLoading/>}><RegionMap location={active} locations={locations} onSelect={pickOnMap}/></Suspense><div className="map-location-caption"><MapPin size={13}/>{active.region} · {active.location_precision}</div></div>}
          </div>
          <div className="detail-panel-actions"><button className="detail-action-primary" onClick={onExport}><Download size={15}/> Download report</button><button className="detail-action-secondary" onClick={onAnalyze}>Compare with another location <ArrowRight size={14}/></button><button className="detail-back-button" onClick={backToGlobe}><Globe2 size={15}/> Back to globe <span>Esc</span></button></div>
          <div className="detail-stepper"><button onClick={() => chooseAdjacent(related[(related.findIndex(item => item.id === selectedId) - 1 + related.length) % related.length])}><ArrowLeft size={14}/>Previous</button><span>Location {locations.findIndex(item => item.id === selectedId) + 1} of {locations.length}</span><button onClick={() => chooseAdjacent(related[(related.findIndex(item => item.id === selectedId) + 1) % related.length])}>Next<ArrowRight size={14}/></button></div>
        </motion.aside>}
      </AnimatePresence>
    </div>
  </section>
}
