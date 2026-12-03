# Training and evaluation

## Status

The repository has a small PyTorch U-Net and a two-step synthetic smoke path. The smoke checkpoint is deliberately marked `smoke: true`; it is not an evaluated model and must never be presented as one. The production trainer and evaluation on a held-out geographic region are still TODO. No dataset was downloaded or training data invented.

## Smoke run

From the repository root, with backend requirements installed:

```sh
python -m ml.train --config ml/configs/flood_rgb.yaml --smoke
```

This writes a checkpoint and a metrics record marked as synthetic to `ml/artifacts/<run>/`. The checkpoint is ignored by Git. The smoke record contains no accuracy values.

## Real training TODO

Before training, manually obtain the dataset through its official project documentation and record the source and license. Create chip manifests that preserve the dataset's region/event split; never randomly split adjacent tiles. Add a Rasterio GeoTIFF loader, fit channel normalization on training chips only, and report metrics only for the held-out region. No official dataset URL or collection identifier is asserted here because it has not been verified in this repository session.

The intended land-use labels are weak labels from ESA WorldCover. Suggested mapping: 80 water; 50 built-up; 40 cropland; 10 and 95 dense vegetation; other classes to bareland/other. The team must decide how to map grassland, shrubland and wetland before preparing labels.

## Colab or Kaggle GPU workflow TODO

1. Install pinned packages with `pip install -r backend/requirements-ml.txt` and choose a PyTorch CUDA wheel using the official PyTorch installer for the runtime.
2. Upload/download the dataset through its official provider and preserve region/event identifiers in the manifest.
3. Implement the GeoTIFF preparation and region split, then train and evaluate on the held-out region.
4. Copy only evaluated `flood_*.pt` and `landuse_*.pt` checkpoints into `backend/weights/`.

There is no trained checkpoint included, and the current API registry does not yet load U-Net checkpoints.
