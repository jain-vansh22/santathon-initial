import { useCallback, useEffect, useRef } from 'react'
import type { MutableRefObject } from 'react'
import { gsap } from 'gsap'
import { useLocationStore } from '../store/locationStore'
import type { LocationRecord } from '../data/locationTypes'

export interface GlobeControls {
  pointOfView: (view: { lat: number; lng: number; altitude: number }, duration?: number) => void
  controls: () => { autoRotate: boolean }
}

export function useFlyTo(globe: MutableRefObject<GlobeControls | undefined>) {
  const timeline = useRef<gsap.core.Timeline | null>(null)
  const showDetail = useLocationStore(state => state.showDetail)
  useEffect(() => () => { timeline.current?.kill() }, [])
  return useCallback((location: LocationRecord) => {
    timeline.current?.kill()
    useLocationStore.getState().beginFly(location.id)
    globe.current?.pointOfView({ lat: location.lat, lng: location.lng, altitude: 0.18 }, 2050)
    const flight = { progress: 0 }
    timeline.current = gsap.timeline({ onComplete: showDetail }).to(flight, { progress: 1, duration: 2.05, ease: 'power2.inOut' })
  }, [globe, showDetail])
}
