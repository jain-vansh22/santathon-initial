# FloodLens architecture

The React/Vite client sends two co-registered images to FastAPI. Both existing analysis endpoints return the original preview images, overlays, statistics, imagery mode, legend and scale. They also return the selected engine, checkpoint provenance and warnings. The UI shows the engine, includes provenance in the JSON report and exposes CNN uncertainty as an optional layer.

| Component | Responsibility |
| --- | --- |
| `ml/manifest.py`, `ml/download.py`, `ml/data.py` | Verify official v1.1 split identities and paired optical chips, load aligned rasters, fit training-only normalization |
| `ml/train.py`, `ml/evaluate.py` | Optimize an SMP U-Net, select by validation IoU, evaluate frozen parameters and mark the checkpoint deployable |
| `backend/cnn_engine.py` | Validate a local RGB checkpoint, cache by file identity/settings, normalize and blend overlapping tiles |
| `backend/model_engine.py` | Build the common image grid, mask clouds, compare water predictions, estimate baseline land use and aggregate impact |
| `backend/main.py` | Serve health, engine/metrics metadata, preset analysis and multipart uploads. Preset caching includes checkpoint identity, device, TTA and warnings. |

Both analysis routes default to `engine=auto`. Use a query parameter for presets or a multipart form field for uploads. A compatible evaluated `backend/weights/flood_rgb.pt` enables the CNN. Missing, incompatible or unevaluated checkpoints return rules with a reason. Explicit `engine=cnn` yields HTTP 400 when unavailable. Synthetic testing requires both `engine=cnn` and `allow_smoke=true`; every synthetic response carries a warning. The CNN never downloads parameters. Startup requires no network. The optional rules change-map helper uses cached DINOv2 weights unless `FLOODLENS_ALLOW_DOWNLOAD=1`.

Both engines operate on the same legacy analysis grid, at most 512 pixels on the longest side. The CNN edge-pads, predicts batches of overlapping tiles (25% overlap), optionally averages horizontal-flip predictions, and blends probabilities with a tapered window. `FLOODLENS_DEVICE=auto|cpu|cuda` selects execution and `FLOODLENS_FLIP_TTA=1` enables flips. Each clear pixel is newly flooded if the after probability exceeds the checkpoint threshold and the before probability is at or below it. The uncertainty overlay uses the larger of the two dates' probability ambiguities, 1 − |2p − 1|. Alpha is zero on clouds. Rules return null for uncertainty.

Land-use labels and priority scores remain heuristic. Rendered RGB is treated as a linear 0–0.30 reflectance stretch. JPEG color curves, false-color bands, scale and misregistration can substantially change the output. Held-out native-chip metrics apply only to the single-date water model. The client assumes `meters_per_pixel` describes the resized analysis grid.

For deployment and the complete data and training commands see [ML.md](ML.md).
