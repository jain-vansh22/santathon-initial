import { Activity, ArrowRight, BarChart3, Check, Download, FileImage, LoaderCircle, Map as MapIcon, Satellite, Upload } from 'lucide-react'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import CompareViewer from './components/CompareViewer'
import { imageryLabels } from './types'
import type { AnalysisResult, ImageryMode, OverlayKey, OverlayVisibility, Preset } from './types'

const api = 'http://127.0.0.1:8000/api'
const layerLabels: Record<OverlayKey, string> = {
  land_use_overlay: 'Land types',
  flood_overlay: 'New water',
  critical_impact_overlay: 'Priority areas',
  uncertainty_overlay: 'Model uncertainty',
}
const GlobeOverview = lazy(() => import('./components/globe/GlobeOverview'))

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response
  try { response = await fetch(api + path, options) }
  catch (error) {
    if (options.signal?.aborted) throw error
    throw new Error('FloodLens could not reach the analysis service. Check that the backend is running.')
  }
  if (response.ok) return response.json() as Promise<T>
  const body = await response.json().catch(() => null) as { detail?: unknown } | null
  if (typeof body?.detail === 'string') throw new Error(body.detail)
  throw new Error(`The request failed (${response.status}). Try again.`)
}

function exportReport(result: AnalysisResult) {
  const blob = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `floodlens-${result.preset_id ?? 'uploaded-scene'}.json`
  link.click()
  URL.revokeObjectURL(url)
}

function Overview({ result, busy, onAnalyze, onAnalyzePreset, onExport }: {
  result: AnalysisResult | null; busy: boolean; onAnalyze: () => void; onAnalyzePreset: (id: string) => void; onExport: () => void
}) {
  if (!result) return <section className="empty-state" aria-live="polite">
    {busy ? <LoaderCircle className="spin" size={25} /> : <Satellite size={25} />}
    <h2>{busy ? 'Preparing your first scene' : 'No scene selected yet'}</h2>
    <p>{busy ? 'Loading the example imagery and analysis.' : 'Choose an example scene or upload a pair of images to begin.'}</p>
    {!busy && <button className="button-primary" onClick={onAnalyze}>Choose a scene <ArrowRight size={16}/></button>}
  </section>

  return <Suspense fallback={<section className="empty-state" role="status"><LoaderCircle className="spin" size={24}/><p>Preparing the interactive globe…</p></section>}><GlobeOverview result={result} busy={busy} onAnalyze={onAnalyze} onAnalyzePreset={onAnalyzePreset} onExport={onExport}/></Suspense>
}

function SceneCard({ preset, active, busy, onClick }: { preset: Preset; active: boolean; busy: boolean; onClick: () => void }) {
  return <button type="button" className={`scene-card${active ? ' selected' : ''}`} aria-pressed={active} disabled={busy} onClick={onClick}>
    <img src={preset.thumbnail} alt=""/><span className="scene-card-copy"><strong>{preset.name}</strong><small>{preset.region}</small></span>{active && <Check size={17} aria-label="Selected"/>}
  </button>
}

export default function App() {
  const [section, setSection] = useState<'overview' | 'map' | 'analyze'>('overview')
  const [presets, setPresets] = useState<Preset[]>([])
  const [result, setResult] = useState<AnalysisResult | null>(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [before, setBefore] = useState<File | null>(null)
  const [after, setAfter] = useState<File | null>(null)
  const [scale, setScale] = useState('10')
  const [mode, setMode] = useState<ImageryMode>('auto')
  const [uploadError, setUploadError] = useState('')
  const [opacity, setOpacity] = useState(72)
  const [visibility, setVisibility] = useState<OverlayVisibility>({
    land_use_overlay: false, flood_overlay: true, critical_impact_overlay: true, uncertainty_overlay: false,
  })
  const running = useRef<AbortController | null>(null)

  async function analyze(id: string | null, body?: FormData) {
    running.current?.abort()
    const controller = new AbortController()
    running.current = controller
    setBusy(true)
    setError('')
    setUploadError('')
    try {
      const path = id === null ? '/analyze/upload' : `/analyze/preset/${encodeURIComponent(id)}`
      const next = await request<AnalysisResult>(path, { method: 'POST', body, signal: controller.signal })
      if (!controller.signal.aborted) {
        setResult(next)
        setSection('overview')
      }
    } catch (reason) {
      if (!controller.signal.aborted) {
        const message = reason instanceof Error ? reason.message : 'Analysis failed. Try again.'
        if (id === null) setUploadError(message)
        else setError(message)
      }
    } finally {
      if (running.current === controller) {
        running.current = null
        setBusy(false)
      }
    }
  }

  useEffect(() => {
    const catalog = new AbortController()
    void request<Preset[]>('/presets', { signal: catalog.signal }).then(setPresets).catch(reason => {
      if (!catalog.signal.aborted) setError(reason instanceof Error ? reason.message : 'Could not load example scenes.')
    })
    const initialPreset = new URLSearchParams(window.location.search).get('scene') || 'kerala'
    const initial = window.setTimeout(() => void analyze(initialPreset), 0)
    return () => {
      window.clearTimeout(initial)
      catalog.abort()
      running.current?.abort()
      running.current = null
    }
  }, [])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!before || !after) return setUploadError('Choose both a before image and an after image.')
    const metres = Number(scale)
    if (!Number.isFinite(metres) || metres <= 0) return setUploadError('Enter a number greater than zero for metres per pixel.')
    const body = new FormData()
    body.append('pre_image', before)
    body.append('post_image', after)
    body.append('meters_per_pixel', String(metres))
    body.append('imagery_mode', mode)
    setUploadError('')
    void analyze(null, body)
  }

  const tabs = [
    { id: 'overview' as const, label: 'Overview', icon: BarChart3 },
    { id: 'map' as const, label: 'Map', icon: MapIcon },
    { id: 'analyze' as const, label: 'Choose images', icon: Upload },
  ]

  return <div className="dashboard-shell">
    <header className="dashboard-header">
      <a className="dashboard-brand" href="/"><span className="brand-symbol"><Satellite size={20}/></span><span>FloodLens</span></a>
      <nav className="dashboard-nav" aria-label="Dashboard sections">
        {tabs.map(({ id, label, icon: Icon }) => <button key={id} type="button" aria-current={section === id ? 'page' : undefined} onClick={() => setSection(id)}><Icon size={16}/>{label}</button>)}
      </nav>
      <div className="dashboard-status" role="status">{busy ? <><LoaderCircle className="spin" size={15}/> Working</> : result ? <><span className="status-led"/> Ready</> : 'Ready when you are'}</div>
    </header>

    <main className="dashboard-main" key={section}>
      <div className="page-heading"><div><p className="eyebrow">FLOODLENS · FIELD REPORT</p><h1>{section === 'overview' ? 'Scene overview' : section === 'map' ? 'Explore the map' : 'Choose images'}</h1><p>{section === 'overview' ? 'A plain-language summary of the latest image pair.' : section === 'map' ? 'Turn map layers on and off to inspect the result.' : 'Start with an example or add your own before-and-after images.'}</p></div>
        {section === 'overview' && result && <button className="button-secondary" onClick={() => setSection('analyze')}><Upload size={16}/> New analysis</button>}
      </div>

      {error && !result && <div className="inline-error" role="alert"><p>{error}</p><button className="button-secondary" onClick={() => void analyze('kerala')}>Retry</button></div>}

      {section === 'overview' && <Overview result={result} busy={busy} onAnalyze={() => setSection('analyze')} onAnalyzePreset={id => void analyze(id)} onExport={() => result && exportReport(result)}/>}

      {section === 'map' && (result ? <div className="map-layout section-enter">
        <div className="map-column"><CompareViewer result={result} visibility={visibility} opacity={opacity}/><div className="map-source">{result.name} · {result.meters_per_pixel} m/px · {result.engines?.flood.name ?? 'Rules baseline'}</div></div>
        <aside className="map-tools"><section className="tool-section"><p className="eyebrow">MAP LAYERS</p><h2>What do you want to see?</h2><div className="layer-options">
          {(Object.keys(layerLabels) as OverlayKey[]).filter(key => Boolean(result.overlays[key])).map(key => <label key={key}><span>{layerLabels[key]}</span><input type="checkbox" checked={visibility[key]} onChange={event => setVisibility(current => ({ ...current, [key]: event.currentTarget.checked }))}/></label>)}
        </div><label className="opacity-slider"><span>Layer strength <output>{opacity}%</output></span><input type="range" min={0} max={100} value={opacity} onChange={event => setOpacity(event.currentTarget.valueAsNumber)}/></label></section>
          <section className="tool-section"><p className="eyebrow">COLOR KEY</p><h2>Map colors</h2><ul className="map-legend">{result.legend.map(item => <li key={item.label}><i style={{ backgroundColor: item.color_hex }}/>{item.label}</li>)}</ul></section>
          <button className="button-secondary full-width" onClick={() => exportReport(result)}><Download size={16}/> Download results</button>
        </aside>
      </div> : <div className="empty-state"><MapIcon size={25}/><h2>Run an analysis to see its map</h2><p>Choose an example or upload your images first.</p><button className="button-primary" onClick={() => setSection('analyze')}>Choose images <ArrowRight size={16}/></button></div>)}

      {section === 'analyze' && <div className="analyze-layout section-enter">
        <section className="analyze-panel"><div className="panel-heading"><div><p className="eyebrow">START HERE</p><h2>Use an example scene</h2></div></div>
          <div className="scene-list">{presets.map(preset => <SceneCard key={preset.id} preset={preset} active={result?.preset_id === preset.id} busy={busy} onClick={() => void analyze(preset.id)}/>)}
          {!presets.length && !error && <p className="help-text">Loading example scenes…</p>}{error && <p className="inline-error" role="alert">{error}</p>}</div>
        </section>
        <section className="analyze-panel"><div className="panel-heading"><div><p className="eyebrow">YOUR IMAGES</p><h2>Or upload a pair</h2><p>Use images of the same place, taken before and after flooding.</p></div></div>
          <form className="upload-form" onSubmit={submit} noValidate>
            <FileField label="Before the flood" filename={before?.name} onSelect={setBefore}/>
            <FileField label="After the flood" filename={after?.name} onSelect={setAfter}/>
            <label className="form-field">Image scale <span className="field-help">Metres represented by one image pixel</span><input type="number" min="0.01" step="any" inputMode="decimal" value={scale} onChange={event => setScale(event.currentTarget.value)}/></label>
            <label className="form-field">Image colors <span className="field-help">Choose auto unless you know the image type</span><select value={mode} onChange={event => setMode(event.currentTarget.value as ImageryMode)}>{Object.entries(imageryLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            {uploadError && <p className="inline-error" role="alert">{uploadError}</p>}
            <button className="button-primary" type="submit" disabled={busy}>{busy ? <LoaderCircle className="spin" size={16}/> : <Activity size={16}/>} Analyze these images</button>
          </form>
        </section>
      </div>}
    </main>
  </div>
}

function FileField({ label, filename, onSelect }: { label: string; filename?: string; onSelect: (file: File | null) => void }) {
  return <label className="file-field"><FileImage size={18}/><span><strong>{label}</strong><small>{filename ?? 'Select an image file'}</small></span><input type="file" accept="image/*" onChange={event => onSelect(event.currentTarget.files?.[0] ?? null)}/></label>
}
