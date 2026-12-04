export const imageryLabels = {
  auto: 'Auto-detect',
  false_color: 'False-Color Optical',
  true_color_turbid: 'True-Color Turbid',
} as const

export type ImageryMode = keyof typeof imageryLabels
export type DetectedImageryMode = Exclude<ImageryMode, 'auto'>
export type Severity = 'Low' | 'Moderate' | 'Severe' | 'Critical'

export interface Preset {
  id: string
  name: string
  region: string
  pre_filename: string
  post_filename: string
  meters_per_pixel: number
  imagery_mode: DetectedImageryMode
  thumbnail: string
}

export interface ImpactClass {
  class_name: string
  flooded_km2: number
  percent_of_flood: number
  color_hex: string
}

export interface AnalysisStats {
  total_area_km2: number
  total_flooded_km2: number
  flooded_percentage: number
  cloud_obscured_percentage: number
  rescue_priority_score: number
  severity_label: Severity
  inference_time_sec: number
  impact_breakdown: ImpactClass[]
}

export interface AnalysisResult {
  preset_id: string | null
  name: string
  meters_per_pixel: number
  images: { pre_image: string; post_image: string }
  engine_used?: string
  engines?: {
    flood: { name: string; checkpoint_id: string | null }
    landuse?: { name: string; checkpoint_id: string | null }
  }
  warnings?: string[]
  imagery_mode_used: DetectedImageryMode
  stats: AnalysisStats
  legend: { label: string; color_hex: string }[]
  overlays: {
    land_use_overlay: string
    uncertainty_overlay?: string | null
    flood_overlay: string
    critical_impact_overlay: string
  }
}

export type OverlayKey = keyof AnalysisResult['overlays']
export type OverlayVisibility = Record<OverlayKey, boolean>
