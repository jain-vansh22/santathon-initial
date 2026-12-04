import { create } from 'zustand'

export type ExperiencePhase = 'GLOBE' | 'FLYING' | 'DETAIL'

interface LocationState {
  selectedId: string
  phase: ExperiencePhase
  setSelectedId: (id: string) => void
  beginFly: (id: string) => void
  showDetail: () => void
  backToGlobe: () => void
}

export const useLocationStore = create<LocationState>(set => ({
  selectedId: 'kerala',
  phase: 'GLOBE',
  setSelectedId: selectedId => set({ selectedId }),
  beginFly: selectedId => set({ selectedId, phase: 'FLYING' }),
  showDetail: () => set({ phase: 'DETAIL' }),
  backToGlobe: () => set({ phase: 'GLOBE' }),
}))
