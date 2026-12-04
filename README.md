# FloodLens

FloodLens compares co-registered before/after imagery and estimates new flooding, baseline land use and affected land types. A fresh checkout uses the offline rules engine. Installing an evaluated Sen1Floods11 RGB U-Net enables automatic CNN water prediction. Land use and impact scores are rule-based estimates.

## Run the app

From the repository root with Python 3.13 and Node.js 20.19 or newer:

```sh
python3 -m venv backend/.venv
. backend/.venv/bin/activate
python -m pip install -r backend/requirements.txt
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

In another terminal:

```sh
cd frontend
npm ci
npm run dev
```

Open `http://127.0.0.1:5173`. Check `http://127.0.0.1:8000/api/engines` for the selected engine, device and checkpoint. DINOv2 is an optional cached change-map helper for rules. Set `FLOODLENS_ALLOW_DOWNLOAD=1` only if you want it fetched.

## Train and evaluate

Open `notebooks/train_flood_kaggle.ipynb` in Kaggle, enable **GPU** and **Internet**, then **Save Version → Save & Run All**. The notebook verifies CUDA, downloads only the optical and hand-label pairs in the official train/validation/test CSVs, runs a separate smoke test, trains and evaluates the best checkpoint. Download the real run from the version's **Output** tab. Install the ML dependencies in the backend environment and place the verified real `best.pt` at `backend/weights/flood_rgb.pt`.

Locally, after installing a matching PyTorch/TorchVision pair:

```sh
python -m pip install -r backend/requirements-ml.txt
python -m ml.download --data ml/data/sen1floods11
python -m ml.train --config ml/configs/flood_rgb.yaml --data ml/data/sen1floods11 --run-name flood-rgb --defer-evaluation
python -m ml.evaluate --run ml/artifacts/flood-rgb --data ml/data/sen1floods11
```

The `gs://sen1floods11/v1.1/` source contains the hand-labeled layers under `data/flood_events/HandLabeled/{S2Hand,LabelHand}/` and official split CSVs under `splits/flood_handlabeled/`. The RGB model uses B4/B3/B2. Held-out scores describe native single-date water segmentation. Rendered imagery, false color, clouds and alignment affect the app's change maps. Supplied demo pairs have no ground-truth flood-change scores.

[Complete ML workflow, exact paths and checkpoint verification](docs/ML.md) · [Architecture and API selection](docs/ARCHITECTURE.md) · [Demo](docs/DEMO.md)

## Local checks

```sh
python -m pip install -r backend/requirements-dev.txt
python -m pytest -q backend/tests
python -m ml.train --config ml/configs/flood_rgb.yaml --smoke
(cd frontend && npm run build && npm run lint)
```

Smoke artifacts carry `smoke: true`, contain no evaluation metrics and are excluded from automatic engine selection.
