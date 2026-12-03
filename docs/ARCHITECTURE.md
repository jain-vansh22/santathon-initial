# Architecture

The current product is a React/Vite frontend and a FastAPI service. The API keeps the original preset and upload response fields, and adds engine provenance and warnings. Its current analysis layers are produced by the rules baseline. DINOv2 is an optional local change-map aid; without local files it falls back to a zero change map, and downloads require `FLOODLENS_ALLOW_DOWNLOAD=1`.

The next architecture step is to move the existing rules code into an engine package, extract shared impact calculations, and add a checkpoint registry and tiled U-Net inference. The current `/api/engines` and `/api/metrics` endpoints are truthful placeholders until those components are implemented.
