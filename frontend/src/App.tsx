import {
  Activity, AlertCircle, BarChart3, ChevronDown, Cloud, Download, Droplets, FileUp, Gauge,
  Layers3, LoaderCircle, Map, Radio, Satellite, ShieldAlert, Target,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import CompareViewer from './components/CompareViewer'
import { imageryLabels } from './types'
import type { AnalysisResult, ImageryMode, OverlayKey, OverlayVisibility, Preset, Severity } from './types'

const api = 'http://127.0.0.1:8000/api'
const layers: { key: OverlayKey; label: string; color: string }[] = [
  { key: 'land_use_overlay', label: 'Baseline Land-Use', color: '#65dda9' },
  { key: 'flood_overlay', label: 'Active Flood Extent', color: '#00E5FF' },
  { key: 'critical_impact_overlay', label: 'Critical Impact Overlap', color: '#FF2A55' },
]
const severityColor: Record<Severity, string> = {
  Low: '#65dda9', Moderate: '#fbbf24', Severe: '#fb923c', Critical: '#FF2A55',
}

async function request<T>(path: string, options: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(api + path, options)
  } catch (error) {
    if (options.signal?.aborted) throw error
    throw new Error('Could not reach the analysis API at 127.0.0.1:8000.')
  }
  if (response.ok) return response.json() as Promise<T>
  const body = await response.json().catch(() => null) as { detail?: unknown } | null
  const detail = body?.detail
  if (typeof detail === 'string') throw new Error(detail)
  if (Array.isArray(detail)) {
    const message = detail.map((item: { loc?: string[]; msg?: string }) =>
      [item.loc?.at(-1), item.msg].filter(Boolean).join(' — ')).filter(Boolean).join('. ')
    if (message) throw new Error(message)
  }
  throw new Error('The analysis request failed (' + response.status + ').')
}

function exportReport(result: AnalysisResult) {
  const { name, imagery_mode_used, meters_per_pixel, stats } = result
  const json = JSON.stringify({ name, imagery_mode_used, meters_per_pixel, stats }, null, 2)
  const url = URL.createObjectURL(new Blob([json + '\n'], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'floodlens-' + (result.preset_id ?? 'custom-pair') + '-relief-report.json'
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function Panel({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return <section className="panel control-panel"><h2>{icon}{title}</h2>{children}</section>
}

function FilePicker({ label, onSelect, filename }: {
  label: string; onSelect: (file: File | null) => void; filename?: string
}) {
  return (
    <label className="file-picker">
      <FileUp size={17} className="shrink-0" />
      <span className="min-w-0">
        <span className="block font-semibold">{label}</span>
        <span className="block truncate text-xs text-slate-400">{filename ?? 'Choose image'}</span>
      </span>
      <input type="file" accept="image/*" className="sr-only"
        onChange={(event) => onSelect(event.currentTarget.files?.[0] ?? null)} />
    </label>
  )
}

function Analytics({ result }: { result: AnalysisResult }) {
  const { stats } = result
  const priority = stats.rescue_priority_score
  const color = severityColor[stats.severity_label]
  const classes = stats.impact_breakdown.filter((item) => item.class_name !== 'Permanent Water')
  const criticalArea = classes.filter((item) =>
    item.class_name === 'Urban / Built-up' || item.class_name === 'Agriculture / Cropland',
  ).reduce((total, item) => total + item.flooded_km2, 0)
  const kpis = [
    { label: 'Total Flooded Area', value: stats.total_flooded_km2.toFixed(2), unit: 'km²', icon: Droplets, color: '#00E5FF' },
    { label: 'Flood Coverage', value: stats.flooded_percentage.toFixed(1), unit: '%', icon: Target, color: '#00E5FF' },
    { label: 'Critical Urban + Crop Flooded', value: criticalArea.toFixed(2), unit: 'km²', icon: ShieldAlert, color: '#FF2A55' },
    { label: 'Cloud-Obscured Area', value: stats.cloud_obscured_percentage.toFixed(1), unit: '%', icon: Cloud, color: '#94a3b8' },
  ]
  return (
    <aside className="stack analytics" aria-label="Relief analytics">
      <section className="panel priority">
        <div className="flex items-center justify-between gap-2">
          <h2><Gauge size={17} /> Rescue Priority</h2>
          <span className="severity" style={{ color, backgroundColor: color + '18' }}>{stats.severity_label}</span>
        </div>
        <div className="score" style={{ color }}>{priority.toFixed(1)}<span> / 100</span></div>
        <div className="progress" role="progressbar" aria-label="Rescue priority score"
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={priority}>
          <span style={{ width: priority + '%', backgroundColor: color }} />
        </div>
      </section>

      <div className="kpi-grid">
        {kpis.map(({ label, value, unit, icon: Icon, color: accent }) => (
          <section className="panel kpi" key={label}>
            <Icon size={18} style={{ color: accent }} />
            <div className="kpi-value">{value}<small> {unit}</small></div>
            <h3>{label}</h3>
          </section>
        ))}
      </div>

      <Panel title="Impact Breakdown" icon={<BarChart3 size={17} />}>
        <div className="chart" aria-label="Flooded area by land-use class in square kilometres">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <BarChart data={classes} layout="vertical" margin={{ top: 0, right: 39, bottom: 0, left: 0 }}>
              <CartesianGrid horizontal={false} stroke="#233044" strokeDasharray="3 4" />
              <XAxis type="number" domain={[0, 'dataMax']} allowDecimals tick={{ fill: '#94a3b8', fontSize: 11 }}
                tickLine={false} axisLine={false} tickCount={4} tickFormatter={(value: number) => value.toFixed(2)} />
              <YAxis type="category" dataKey="class_name" width={104} tickLine={false} axisLine={false}
                tick={{ fill: '#cbd5e1', fontSize: 11 }}
                tickFormatter={(label: string) => label === 'Agriculture / Cropland' ? 'Cropland' : label} />
              <Tooltip cursor={{ fill: '#17243a' }} contentStyle={{ background: '#0c1626', border: '1px solid #334155', borderRadius: 8 }}
                formatter={(value) => [Number(value).toFixed(2) + ' km²', 'Flooded area']} />
              <Bar dataKey="flooded_km2" maxBarSize={12} radius={[0, 4, 4, 0]} isAnimationActive={false}>
                {classes.map((item) => <Cell key={item.class_name} fill={item.color_hex} />)}
                <LabelList dataKey="flooded_km2" position="right" fill="#e2e8f0" fontSize={11}
                  formatter={(value) => Number(value).toFixed(2)} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Panel>
      <button className="export-button" type="button" onClick={() => exportReport(result)}><Download size={17} /> Export Relief Report <span>JSON</span></button>
    </aside>
  )
}

export default function App() {
  const [presets, setPresets] = useState<Preset[]>([])
  const [result, setResult] = useState<AnalysisResult | null>(null)
  const [busy, setBusy] = useState<string | null>('kerala')
  const [scenarioError, setScenarioError] = useState('')
  const [uploadError, setUploadError] = useState('')
  const [catalogError, setCatalogError] = useState('')
  const [before, setBefore] = useState<File | null>(null)
  const [after, setAfter] = useState<File | null>(null)
  const [scale, setScale] = useState('100')
  const [mode, setMode] = useState<ImageryMode>('auto')
  const [visibility, setVisibility] = useState<OverlayVisibility>({
    land_use_overlay: false, flood_overlay: true, critical_impact_overlay: true,
  })
  const [opacity, setOpacity] = useState(75)
  const running = useRef<AbortController | null>(null)

  async function analyze(id: string | null, body?: FormData) {
    running.current?.abort()
    const controller = new AbortController()
    running.current = controller
    const setError = id === null ? setUploadError : setScenarioError
    setError('')
    setBusy(id ?? 'upload')
    try {
      const path = id === null ? '/analyze/upload' : '/analyze/preset/' + encodeURIComponent(id)
      const next = await request<AnalysisResult>(path, { method: 'POST', body, signal: controller.signal })
      if (!controller.signal.aborted) setResult(next)
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Analysis failed.')
    } finally {
      if (running.current === controller) {
        running.current = null
        setBusy(null)
      }
    }
  }

  useEffect(() => {
    const catalog = new AbortController()
    void request<Preset[]>('/presets', { signal: catalog.signal }).then(setPresets).catch((error: unknown) => {
      if (!catalog.signal.aborted) setCatalogError(error instanceof Error ? error.message : 'Could not load scenarios.')
    })
    const initialAnalysis = window.setTimeout(() => void analyze('kerala'), 0)
    return () => {
      window.clearTimeout(initialAnalysis)
      catalog.abort()
      running.current?.abort()
      running.current = null
    }
  }, [])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!before || !after) return setUploadError('Choose both pre-flood and post-flood images.')
    const meters = Number(scale)
    if (!Number.isFinite(meters) || meters <= 0) return setUploadError('Enter a positive number for meters per pixel.')
    const body = new FormData()
    body.append('pre_image', before)
    body.append('post_image', after)
    body.append('meters_per_pixel', String(meters))
    body.append('imagery_mode', mode)
    void analyze(null, body)
  }

  return (
    <div className="app-shell min-h-screen bg-slate-950">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark"><Satellite size={24} /></span>
          <div><div className="brand-title">FloodLens <span>AI</span></div><p>Satellite Land-Use &amp; Flood Impact Segmentation</p></div>
        </div>
        <div className="telemetry" aria-label="Analysis telemetry">
          <span><Radio size={15} /><b>{result ? imageryLabels[result.imagery_mode_used] : 'Awaiting imagery'}</b></span>
          <span><Activity size={15} /> Inference <b>{result ? result.stats.inference_time_sec.toFixed(2) + ' s' : '—'}</b></span>
          <span><Cloud size={15} /> Cloud obscured <b>{result ? result.stats.cloud_obscured_percentage.toFixed(1) + '%' : '—'}</b></span>
        </div>
      </header>

      <main className="dashboard">
        <div className="scene-title">
          <div><div className="section-eyebrow"><Map size={15} /> Flood impact assessment</div>
            <h1>{result?.name ?? 'Satellite flood analysis'}</h1></div>
          <div className="scene-status" role="status">
            {busy ? <><LoaderCircle size={15} className="animate-spin" /> Analyzing imagery</>
              : result ? <><span className="status-dot" /> Analysis ready</> : 'Awaiting analysis'}
          </div>
        </div>
        <div className="dashboard-grid">
          <aside className="stack controls" aria-label="Analysis controls">
            <Panel title="Demo Scenarios" icon={<Map size={17} />}>
              <div className="scenario-list">
                {presets.map((preset) => (
                  <button type="button" className="scenario" key={preset.id} disabled={busy === preset.id}
                    aria-pressed={result?.preset_id === preset.id} onClick={() => void analyze(preset.id)}>
                    <img src={preset.thumbnail} alt="" />
                    <span className="min-w-0"><strong>{preset.name}</strong>
                      <span>{preset.region} · {preset.meters_per_pixel.toFixed(2)} m/px</span></span>
                  </button>
                ))}
                {!presets.length && !catalogError && <p className="text-sm text-slate-400">Loading scenarios…</p>}
              </div>
              {(catalogError || scenarioError) && <p className="error" role="alert">{catalogError || scenarioError}</p>}
            </Panel>

            <Panel title="Custom Satellite Pair Upload" icon={<FileUp size={17} />}>
              <form className="upload-form" onSubmit={submit} noValidate>
                <div className="file-grid">
                  <FilePicker label="Pre-Flood" filename={before?.name} onSelect={setBefore} />
                  <FilePicker label="Post-Flood" filename={after?.name} onSelect={setAfter} />
                </div>
                <label>Meters/Pixel<input type="number" min="0" step="any" inputMode="decimal" value={scale}
                  onChange={(event) => setScale(event.currentTarget.value)} /></label>
                <label>Imagery Mode<span className="mode-select"><select value={mode} onChange={(event) => setMode(event.currentTarget.value as ImageryMode)}>
                  {Object.entries(imageryLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
                </select><ChevronDown size={15} aria-hidden="true" /></span></label>
                {uploadError && <p className="error" role="alert"><AlertCircle size={15} /> {uploadError}</p>}
                <button className="analyze-button" type="submit" disabled={busy === 'upload'}>
                  {busy === 'upload' ? <LoaderCircle size={17} className="animate-spin" /> : <Target size={17} />}
                  Analyze Impact
                </button>
              </form>
            </Panel>

            <Panel title="Overlay Controls" icon={<Layers3 size={17} />}>
              <div className="layer-list">
                {layers.map(({ key, label, color }) => (
                  <label className="layer" key={key}><span><i style={{ backgroundColor: color }} />{label}</span>
                    <input type="checkbox" role="switch" checked={visibility[key]} onChange={(event) =>
                      setVisibility({ ...visibility, [key]: event.currentTarget.checked })} />
                  </label>
                ))}
              </div>
              <label className="opacity-control">
                <span>Overlay opacity <output>{opacity}%</output></span>
                <input type="range" min={0} max={100} value={opacity} onChange={(event) => setOpacity(event.currentTarget.valueAsNumber)} />
              </label>
            </Panel>

            {result && <Panel title="Color Legend" icon={<Layers3 size={17} />}>
              <ul className="legend-list">{result.legend.map((item) =>
                <li key={item.label}><i style={{ backgroundColor: item.color_hex }} />{item.label}</li>)}</ul>
            </Panel>}
          </aside>

          {result ? <CompareViewer result={result} visibility={visibility} opacity={opacity} />
            : <section className="panel map-placeholder" aria-label="Satellite comparison">
              {busy ? <LoaderCircle size={27} className="animate-spin" /> : <Satellite size={27} />}
              <p>{busy ? 'Preparing satellite comparison…' : 'Select a scenario or upload a satellite pair.'}</p>
            </section>}

          {result && <Analytics result={result} />}
        </div>
      </main>
    </div>
  )
}


