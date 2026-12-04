# Adding a scene location

The scene explorer reads its markers from [`locations.json`](./locations.json). It contains the two real image samples already in FloodLens and nine clearly marked synthetic demo points.

To add a real sample, copy a record and update these fields:

- `id`: unique, URL-safe key.
- `name`, `region`, `country`, `sensor`, `date`, `resolution_m`: metadata known for the image pair. Use `null` for an unknown date.
- `lat`, `lng`: a documented representative coordinate. Set `location_precision` to `approximate region center` unless the source imagery includes exact georeferencing.
- `placeholder`: keep `false` for real samples. Set `true` only for fabricated demo records; the interface will label them synthetic.
- `new_water_km2`, `scene_share_pct`, `cloud_pct`, `affected_built_cropland_km2`, `impact_score`, and `land_type_breakdown`: fallback display values. Real sample values are replaced by the current API analysis when that scene runs.
- `before_image`, `after_image`, and `flood_geojson`: use valid asset URLs and real geographic bounds only when the source provides them. Otherwise use `null`; the UI will not draw a real flood polygon.
- `summary`: short plain-language description. State clearly when geometry or values are synthetic.

Run the frontend from `frontend/` with `npm install` and `npm run dev`. The dependencies added for the globe and map are declared in `package.json` and locked in `package-lock.json`.

Current sample chips are not georeferenced. Their comparison map uses an approximate region center and labels that placement; do not treat it as a spatially accurate flood map. Replace it with real image bounds/GeoJSON when geospatial metadata becomes available.
