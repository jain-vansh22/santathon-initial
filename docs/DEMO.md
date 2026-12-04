# Run a FloodLens demo

1. Start the backend and frontend using the repository README. Open `http://127.0.0.1:8000/api/engines`. A fresh checkout reports rules. An evaluated RGB checkpoint at `backend/weights/flood_rgb.pt` enables CNN in automatic mode.
2. Open the Sutlej true-color preset. Read the engine and warnings above the map. Toggle baseline land use and flood extent. With CNN selected, enable the amber uncertainty layer to see where either date has an ambiguous water probability. Clouds are suppressed. Kerala uses false-color imagery and lies outside the CNN's training input convention.
3. Show the provenance and checkpoint ID in the exported report. Use the evaluated run's `metrics.json` and `samples/` to discuss held-out single-date water performance. The presets are illustrative image pairs with no labeled accuracy measurement.
4. Compare the same pair with explicit rules or query the available engines from another terminal.

```sh
curl -s http://127.0.0.1:8000/api/engines
curl -s -X POST 'http://127.0.0.1:8000/api/analyze/preset/sutlej?engine=rules' -o /tmp/floodlens-rules.json
curl -s -X POST 'http://127.0.0.1:8000/api/analyze/preset/sutlej?engine=auto' -o /tmp/floodlens-auto.json
```

For the Kaggle GPU run, checkpoint hash check and installation commands see [ML.md](ML.md).
