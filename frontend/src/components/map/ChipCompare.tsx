import { useEffect, useRef, useState } from 'react'
import { Map as MapLibreMap, setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import Compare from '@maplibre/maplibre-gl-compare'
import 'maplibre-gl/dist/maplibre-gl.css'
import '@maplibre/maplibre-gl-compare/style.css'
import type { LocationRecord } from '../../data/locationTypes'
import type { AnalysisResult } from '../../types'

setWorkerUrl(workerUrl)

const style = {
  version: 8 as const,
  sources: { imagery: { type: 'raster' as const, tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, attribution: 'Imagery © Esri and contributors' } },
  layers: [{ id: 'imagery', type: 'raster' as const, source: 'imagery' }],
}

function imageBounds(location: LocationRecord, imageWidth: number, resolutionM: number): [[number, number], [number, number], [number, number], [number, number]] {
  const halfHeight = Math.max(0.003, (imageWidth * resolutionM / 2) / 111_320)
  const halfWidth = halfHeight / Math.max(0.2, Math.cos(location.lat * Math.PI / 180))
  return [[location.lng - halfWidth, location.lat + halfHeight], [location.lng + halfWidth, location.lat + halfHeight], [location.lng + halfWidth, location.lat - halfHeight], [location.lng - halfWidth, location.lat - halfHeight]]
}

export default function ChipCompare({ result, location }: { result: AnalysisResult; location: LocationRecord }) {
  const wrapper = useRef<HTMLDivElement>(null), beforeNode = useRef<HTMLDivElement>(null), afterNode = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!wrapper.current || !beforeNode.current || !afterNode.current) return
    const image = new Image()
    image.src = result.images.pre_image
    let beforeMap: MapLibreMap | null = null
    let afterMap: MapLibreMap | null = null
    let compare: Compare | null = null
    let cancelled = false
    image.onload = () => {
      if (cancelled || !wrapper.current || !beforeNode.current || !afterNode.current) return
      const center: [number, number] = [location.lng, location.lat]
      const initial = { center, zoom: 8, interactive: true, attributionControl: { compact: true }, style }
      beforeMap = new MapLibreMap({ ...initial, container: beforeNode.current })
      afterMap = new MapLibreMap({ ...initial, container: afterNode.current })
      const corners = imageBounds(location, image.naturalWidth, result.meters_per_pixel)
      const addChip = (map: MapLibreMap, id: string, imageUrl: string, title: string) => {
        map.once('load', () => {
          if (cancelled) return
          map.addSource(id, { type: 'image', url: imageUrl, coordinates: corners })
          map.addLayer({ id: `${id}-layer`, type: 'raster', source: id, paint: { 'raster-opacity': 0.88 } })
          map.getCanvas().setAttribute('aria-label', `${title} image chip, shown at an approximate regional location`)
        })
      }
      addChip(beforeMap, 'before-chip', result.images.pre_image, 'Before')
      addChip(afterMap, 'after-chip', result.images.post_image, 'After')
      const install = () => {
        if (cancelled || !beforeMap || !afterMap || !wrapper.current) return
        compare = new Compare(beforeMap, afterMap, wrapper.current, { orientation: 'vertical' })
        compare.setSlider(wrapper.current.clientWidth / 2)
      }
      Promise.all([new Promise<void>(resolve => beforeMap?.once('load', () => resolve())), new Promise<void>(resolve => afterMap?.once('load', () => resolve()))]).then(install).catch(() => setFailed(true))
    }
    image.onerror = () => setFailed(true)
    return () => {
      cancelled = true
      compare?.remove()
      beforeMap?.remove()
      afterMap?.remove()
    }
  }, [result.images.pre_image, result.images.post_image, result.meters_per_pixel, location])

  if (failed) return <div className="chip-map-fallback">The map comparison could not load. The before-and-after image comparison is still available in the Map tab.</div>
  return <div className="chip-compare-wrap"><div className="chip-compare-labels"><span>BEFORE IMAGE CHIP</span><span>AFTER IMAGE CHIP</span></div><div className="chip-map-compare" ref={wrapper}><div className="chip-map-layer" ref={beforeNode}/><div className="chip-map-layer" ref={afterNode}/></div><p>Image chips use an approximate regional center and scale for display. They do not carry geographic bounds in this dataset.</p></div>
}
