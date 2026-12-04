export interface LandBreakdownItem {
  class: string
  km2: number
  color: string
}

export interface LocationRecord {
  id: string
  name: string
  region: string
  country: string
  lat: number
  lng: number
  date: string | null
  sensor: string
  resolution_m: number
  new_water_km2: number
  scene_share_pct: number
  cloud_pct: number
  affected_built_cropland_km2: number
  impact_score: number
  impact_label: string
  land_type_breakdown: LandBreakdownItem[]
  before_image: string | null
  after_image: string | null
  flood_geojson: GeoJSON.FeatureCollection | null
  summary: string
  placeholder: boolean
  location_precision: string
}
