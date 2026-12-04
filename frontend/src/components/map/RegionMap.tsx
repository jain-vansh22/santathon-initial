import { useEffect, useMemo, useRef } from 'react'
import Map, { Layer, Marker, NavigationControl, Source } from 'react-map-gl/maplibre'
import type { MapRef } from 'react-map-gl/maplibre'
import { setWorkerUrl } from 'maplibre-gl'
import { area } from '@turf/turf'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { LocationRecord } from '../../data/locationTypes'

setWorkerUrl(workerUrl)

const satelliteStyle = {
  version: 8 as const,
  sources: {
    imagery: {
      type: 'raster' as const,
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
      tileSize: 256,
      attribution: 'Imagery © Esri and contributors',
    },
  },
  layers: [{ id: 'imagery', type: 'raster' as const, source: 'imagery', paint: { 'raster-saturation': -0.1 } }],
}

export default function RegionMap({ location, locations, onSelect }: { location: LocationRecord; locations: LocationRecord[]; onSelect: (item: LocationRecord) => void }) {
  const map = useRef<MapRef>(null)
  const outlineAreaKm2 = location.flood_geojson ? area(location.flood_geojson) / 1_000_000 : null
  const floodStyle = useMemo(() => ({
    id: 'synthetic-water', type: 'fill' as const,
    paint: { 'fill-color': '#22bfe8', 'fill-opacity': 0.34, 'fill-outline-color': '#81eaff' },
  }), [])
  const floodEdgeStyle = useMemo(() => ({ id: 'synthetic-water-edge', type: 'line' as const, paint: { 'line-color': '#a2f1ff', 'line-width': 2, 'line-opacity': 0.72 } }), [])
  useEffect(() => {
    if (!location.placeholder) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const started = performance.now()
    const pulse = window.setInterval(() => {
      const nativeMap = map.current?.getMap()
      if (nativeMap?.getLayer('synthetic-water-edge')) nativeMap.setPaintProperty('synthetic-water-edge', 'line-opacity', 0.52 + .34 * ((Math.sin((performance.now() - started) / 630) + 1) / 2))
    }, 100)
    return () => window.clearInterval(pulse)
  }, [location.id, location.placeholder])
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    map.current?.flyTo({ center: [location.lng, location.lat], zoom: 9, duration: reduce ? 0 : 900 })
  }, [location.id, location.lat, location.lng])

  return <div className="region-map" aria-label="Satellite map showing approximate scene location">
    <Map ref={map} initialViewState={{ longitude: location.lng, latitude: location.lat, zoom: 6 }} mapStyle={satelliteStyle} attributionControl={{ compact: true }}>
      {location.placeholder && location.flood_geojson && <Source id="synthetic-flood" type="geojson" data={location.flood_geojson}><Layer {...floodStyle} /><Layer {...floodEdgeStyle}/></Source>}
      {locations.map(item => <Marker key={item.id} longitude={item.lng} latitude={item.lat} anchor="center" onClick={event => { event.originalEvent.stopPropagation(); onSelect(item) }}>
        <button className={`region-pin${item.id === location.id ? ' active' : ''}${item.placeholder ? ' synthetic' : ''}`} aria-label={`${item.name}${item.placeholder ? ', synthetic placeholder' : ''}`} title={item.placeholder ? 'Synthetic placeholder point' : 'Approximate region center'}><span/></button>
      </Marker>)}
      <NavigationControl position="top-right" showCompass={false}/>
    </Map>
    <div className="region-map-attribution">Imagery © Esri and contributors</div>
    {location.placeholder && outlineAreaKm2 !== null && <div className="region-map-shape-note">Illustrative polygon area · {outlineAreaKm2.toFixed(1)} km²</div>}
  </div>
}
