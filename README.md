# FloodLens

FloodLens compares co-registered before and after satellite images and estimates newly flooded areas, baseline land use and affected land types. The current application uses a **Rules baseline**; it does not yet contain a trained flood or land-use network. Its DINOv2 change map is optional and reads cached model files only by default.

## Run locally

Use Python 3.13 and Node.js 20.19 or newer.

```sh
cd backend
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/uvicorn main:app --host 127.0.0.1 --port 8000
```

In a second terminal:

```sh
cd frontend
npm ci
npm run dev
```

Open http://127.0.0.1:5173. The API docs are at http://127.0.0.1:8000/docs. The app starts without network access or model weights. If DINOv2 is not already cached, analysis continues with a zero change map and returns a warning. To permit a model download, set `FLOODLENS_ALLOW_DOWNLOAD=1` before starting the API.

## Dependencies

Backend versions are pinned in `backend/requirements.txt`. For a CPU-only PyTorch setup, follow the official PyTorch selector at https://pytorch.org/get-started/locally/ and choose CPU for your OS before installing the remaining requirements. Training dependencies and the data workflow will be documented in `docs/ML.md` as the ML package is added.

## Current limits

The included scenes are demo imagery. They are not a labeled evaluation dataset. Land use is a rule-based estimate; the impact index is a heuristic and has not been validated. Cloud cover can hide the surface. JPG uploads do not carry georeferencing, so outputs are image overlays rather than map coordinates.
