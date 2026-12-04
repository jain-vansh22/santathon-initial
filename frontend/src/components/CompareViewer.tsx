import { ArrowLeftRight, Columns2, ScanLine } from 'lucide-react'
import { useState } from 'react'
import type { PointerEvent, SyntheticEvent } from 'react'
import type { AnalysisResult, OverlayKey, OverlayVisibility } from '../types'

const overlayOrder: OverlayKey[] = ['land_use_overlay', 'flood_overlay', 'critical_impact_overlay', 'uncertainty_overlay']

interface Props {
  result: AnalysisResult
  visibility: OverlayVisibility
  opacity: number
}

export default function CompareViewer({ result, visibility, opacity }: Props) {
  const [view, setView] = useState<'swipe' | 'side'>('swipe')
  const [position, setPosition] = useState(50)
  const [size, setSize] = useState({ width: 0, height: 0, source: '' })
  const measured = size.source === result.images.post_image
  const ratio = measured ? size.width / size.height : 1
  const frameStyle = { aspectRatio: ratio, width: `min(100%, calc(var(--map-height) * ${ratio}))` }

  function measure(event: SyntheticEvent<HTMLImageElement>) {
    const { naturalWidth, naturalHeight } = event.currentTarget
    setSize({ width: naturalWidth, height: naturalHeight, source: result.images.post_image })
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect()
    setPosition(Math.min(100, Math.max(0, (event.clientX - bounds.left) * 100 / bounds.width)))
  }

  function overlays() {
    return overlayOrder.filter((key) => visibility[key] && result.overlays[key]).map((key) => (
      <img key={key} className="raster" src={result.overlays[key] ?? undefined} alt="" aria-hidden="true"
        draggable={false} style={{ opacity: opacity / 100 }} />
    ))
  }

  return (
    <section className="panel viewer" aria-label="Satellite comparison">
      <div className="viewer-toolbar">
        <h2><ScanLine size={17} /> Before and after</h2>
        <div className="view-switch" role="group" aria-label="Comparison view">
          <button type="button" aria-pressed={view === 'swipe'} onClick={() => setView('swipe')}>
            <ArrowLeftRight size={15} /> Swipe
          </button>
          <button type="button" aria-pressed={view === 'side'} onClick={() => setView('side')}>
            <Columns2 size={15} /> Side by side
          </button>
        </div>
      </div>

      <div className="map-stage">
        {view === 'swipe' ? (
          <div className="map-frame swipe-frame" style={frameStyle}
            onPointerDown={(event) => {
              if (event.button !== 0) return
              event.currentTarget.setPointerCapture(event.pointerId)
              move(event)
            }} onPointerMove={(event) => {
              if (event.currentTarget.hasPointerCapture(event.pointerId)) move(event)
            }}>
            <img className="raster" src={result.images.post_image} alt="Post-flood satellite image" onLoad={measure} draggable={false} />
            <img className="raster" src={result.images.pre_image} alt="Pre-flood satellite image" draggable={false}
              style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }} />
            {overlays()}
            <span className="map-label left-3">Before</span>
            <span className="map-label right-3">After</span>
            <input className="sr-only divider-input" type="range" min={0} max={100} step={1}
              value={Math.round(position)} aria-label="Comparison divider" aria-valuetext={`${Math.round(position)}% pre-flood`}
              onChange={(event) => setPosition(event.currentTarget.valueAsNumber)} />
            <span className="divider" style={{ left: `${position}%` }} aria-hidden="true">
              <span><ArrowLeftRight size={20} /></span>
            </span>
          </div>
        ) : (
          <div className="side-grid">
            <div className="map-frame" style={frameStyle}>
              <img className="raster" src={result.images.pre_image} alt="Pre-flood satellite image" draggable={false} />
              {visibility.land_use_overlay && <img className="raster" src={result.overlays.land_use_overlay} alt="" style={{ opacity: opacity / 100 }} />}
              <span className="map-label left-3">Before</span>
            </div>
            <div className="map-frame" style={frameStyle}>
              <img className="raster" src={result.images.post_image} alt="Post-flood satellite image" onLoad={measure} draggable={false} />
              {overlays()}
              <span className="map-label left-3">After</span>
            </div>
          </div>
        )}
      </div>

      <div className="viewer-footer">
        <span>{view === 'swipe' ? 'Drag the handle to compare images' : 'Images are shown side by side'}</span>
        {measured && <span>{size.width} × {size.height} px · {result.meters_per_pixel.toFixed(2)} m/px</span>}
      </div>
    </section>
  )
}
