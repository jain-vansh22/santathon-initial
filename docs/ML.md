# Flood segmentation training

The real model learns a single-date water mask from optical imagery. FloodLens derives newly flooded pixels by comparing two predictions. There is no repository-supplied evaluated checkpoint or accuracy figure. The separate two-step synthetic run tests the optimizer and artifact writer.

## Data contract

The official release is under `gs://sen1floods11/v1.1/`. The downloader preserves the following paths relative to the directory given to `--data`.

| Purpose | Path below the bucket |
| --- | --- |
| 13-band Sentinel-2 L1C inputs | `v1.1/data/flood_events/HandLabeled/S2Hand/` |
| Hand-delineated water labels | `v1.1/data/flood_events/HandLabeled/LabelHand/` |
| Train | `v1.1/splits/flood_handlabeled/flood_train_data.csv` |
| Validation | `v1.1/splits/flood_handlabeled/flood_valid_data.csv` |
| Test | `v1.1/splits/flood_handlabeled/flood_test_data.csv` |

Checked the official README and GCS object listings for both layers and the split directory. The downloader rechecks the listings, official CSV hashes, and each downloaded object's checksum. It reads the event and chip ID from the split's S1 filename to locate the paired S2Hand and LabelHand files. For example, the layer suffix changes while `Bolivia_103757` stays the same. This example illustrates the naming convention. The separate `flood_bolivia_data.csv` is outside the requested standard split. Only pairs referenced by the three selected manifests are fetched. Missing files, duplicate memberships and changed manifests raise errors.

Rasterio checks the 512 × 512 grid, georeferencing, 13 optical bands and single signed-integer label band. It reads selected bands by name, accepts 16-bit integer optical samples, scales digital numbers by 10,000 and excludes invalid imagery. Labels are dry (0), water (1) and ignored (−1). Invalid pixels are excluded from normalization, loss and every confusion matrix. Training mean and population standard deviation are measured on valid labeled training pixels before augmentation. Missing optical observations are filled with the training mean for the network.

Data citation: Bonafilia, Tellman, Anderson and Issenberg, CVPR Workshops 2020. [Official project and band order](https://github.com/cloudtostreet/Sen1Floods11) · [Release layout](https://github.com/cloudtostreet/Sen1Floods11/blob/master/docs/README.md) · [Official GCS split listing](https://storage.googleapis.com/storage/v1/b/sen1floods11/o?prefix=v1.1%2Fsplits%2Fflood_handlabeled%2F&fields=items(name,md5Hash))

## Run locally

Run commands from the repository root with Python 3.11 or newer. Use a dedicated training environment. Install a matching PyTorch/TorchVision pair for the device first. For a Linux CPU environment:

```sh
python3 -m venv .venv-ml
. .venv-ml/bin/activate
python -m pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu
python -m pip install -r backend/requirements-ml.txt
python -m ml.train --config ml/configs/flood_rgb.yaml --smoke --run-name smoke-local
python -m ml.download --data ml/data/sen1floods11
python -m ml.train --config ml/configs/flood_rgb.yaml --data ml/data/sen1floods11 --run-name flood-rgb --defer-evaluation
python -m ml.evaluate --run ml/artifacts/flood-rgb --data ml/data/sen1floods11
```

On macOS use `python -m pip install torch torchvision` in place of the Linux CPU-index command. On a CUDA workstation use the command for its platform in the [official PyTorch installer](https://pytorch.org/get-started/locally/). The trainer selects CUDA when available and CPU otherwise. Use a new run name for another experiment. Omitting `--defer-evaluation` runs the evaluator automatically after training.

## Model and results

The RGB config selects B4, B3 and B2 in display order. The multispectral config adds B8. The YAML controls band order/count, encoder, seed, batch and crop sizes, workers, learning rate, epochs, patience and probability threshold. The default SMP U-Net has a ResNet-34 encoder, one logit and no pretrained weights. Setting `encoder_weights: imagenet` explicitly enables pretrained initialization and may download weights during training. Restore always initializes with weights disabled.

Training uses seeded sampling, paired crops, right-angle rotations and flips, masked Dice + BCE, AdamW, a validation-IoU plateau scheduler, gradient clipping, CUDA mixed precision, and early stopping. Floating-point results can vary by hardware and software. Validation and test use complete 512 × 512 chips. Test labels never select epochs or tune the threshold.

Each real run goes to `ml/artifacts/<run_name>/`.

| Artifact | Contents |
| --- | --- |
| `best.pt` | Best epoch's parameters, architecture/config, bands, training normalization, class names, source revision/digest, UTC run date, and `smoke: false`. Successful evaluation adds a validation/test record required for deployment. |
| `history.csv` | Epoch, training loss, validation IoU and learning rate |
| `metrics.json` | Validation and test water IoU, F1, precision, recall, pooled pixel confusion matrices, actual chip and pixel counts, split checksums, dates, checkpoint SHA-256 and test baselines |
| `samples/*.png` | First three test chips, in manifest order. Left to right: linear RGB preview (first selected band in grayscale without RGB), reference, prediction. Gray in either mask marks ignored pixels. |

Matrix rows are ground truth and columns are prediction, both ordered dry, water. Undefined ratios are JSON null. The always-dry baseline sees the same test pixels. When B3 and B8 are selected, per-chip Otsu uses (green − NIR)/(green + NIR) on finite optical observations, with a zero cutoff for constant scenes and zero NDWI for zero denominators. Threshold fitting never sees labels. Paired-image app change rules require a second date and are skipped. Metrics cover the official chip split. They do not establish performance on unseen regions, disaster response, rendered uploads, land use, or two-date change.

## Kaggle GPU workflow

1. Import `notebooks/train_flood_kaggle.ipynb` with **File → Import Notebook** in a private Kaggle notebook. An already-imported draft can be used directly.
2. Under **Session options**, enable Internet and select an available GPU. Kaggle may require phone verification. Choose **Save Version → Save & Run All** and check the accelerator in the version dialog. This runs all notebook cells and retains outputs. In an interactive session, **Run All** also executes the cells.
3. The notebook prints the GPU before installation, constrains both preinstalled torch distributions during pip resolution, then tests a CUDA tensor in a fresh interpreter. It clones the configured GitHub remote. A verified embedded snapshot handles a private or out-of-date remote. Source, data and intermediates live under `/tmp` during the Kaggle run.
4. Watch the data counts, smoke output, epoch logs and held-out evaluation. A completed version's **Output** tab contains `outputs/sen1floods11-rgb-<timestamp>/` with the real artifacts and resolved package versions. Smoke runs are under `outputs/synthetic/`.
5. Download the real run folder. Keep its metrics and examples alongside your copy of the run. Install its evaluated checkpoint using the commands below.

Refresh the bundled ML sources after editing training code with `python notebooks/pack_source.py`. The notebook validates its snapshot SHA-256 before use. Code for device selection follows the [Kaggle GPU image project](https://github.com/Kaggle/docker-python) and [PyTorch installation guide](https://pytorch.org/get-started/locally/).

## Use the evaluated RGB model in FloodLens

From the repository root with the backend environment active, install the ML requirements alongside the backend packages. Set RUN to the extracted real run directory.

```sh
RUN=ml/artifacts/flood-rgb
python -m pip install -r backend/requirements.txt -r backend/requirements-ml.txt
python -c 'import sys,json,hashlib,pathlib; p=pathlib.Path(sys.argv[1]); m=json.loads((p/"metrics.json").read_text()); assert m["smoke"] is False and m["test"]["valid_pixels"] > 0 and hashlib.sha256((p/"best.pt").read_bytes()).hexdigest()==m["checkpoint_sha256"]' "$RUN"
mkdir -p backend/weights
cp "$RUN/best.pt" backend/weights/flood_rgb.pt.tmp
mv backend/weights/flood_rgb.pt.tmp backend/weights/flood_rgb.pt
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Open `http://127.0.0.1:8000/api/engines` and compare the selected CNN checkpoint ID with the SHA-256 in the run's metrics. Keep weights from a trusted source. Multispectral checkpoints can be evaluated offline. The app's image interface supplies three rendered channels only.
