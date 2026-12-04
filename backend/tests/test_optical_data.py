"""Synthetic fixtures for split checks and GeoTIFF preprocessing. No remote data."""
import base64
import hashlib
from pathlib import Path
import sys

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).parents[2]))
from ml import manifest


def test_manifest_checks_identity_membership_and_pair_existence(tmp_path, monkeypatch):
    split_dir = tmp_path / manifest.SPLITS
    split_dir.mkdir(parents=True)
    official = {}
    for i, split in enumerate(("train", "validation", "test")):
        key = f"Fixture_{i}"
        filename = split + ".csv"
        payload = f"{key}_S1Hand.tif,{key}_LabelHand.tif\n".encode()
        (split_dir / filename).write_bytes(payload)
        official[split] = (filename, base64.b64encode(hashlib.md5(payload).digest()).decode())
    monkeypatch.setattr(manifest, "OFFICIAL", official)
    with pytest.raises(FileNotFoundError):
        manifest.manifests(tmp_path)
    for chips in manifest.manifests(tmp_path, check_files=False).values():
        for path in (chips[0].image, chips[0].label):
            path.parent.mkdir(exist_ok=True, parents=True)
            path.touch()
    result = manifest.manifests(tmp_path)
    assert [c.key for c in result["validation"]] == ["Fixture_1"]
    (split_dir / "test.csv").write_bytes((split_dir / "train.csv").read_bytes())
    with pytest.raises(ValueError, match="official"):
        manifest.manifests(tmp_path)
    official["test"] = ("test.csv", official["train"][1])
    with pytest.raises(ValueError, match="duplicate"):
        manifest.manifests(tmp_path)


def test_rasterio_band_order_train_stats_and_nodata(tmp_path):
    rasterio = pytest.importorskip("rasterio", reason="requires the optional training environment")
    from ml.data import FloodChips, fit_normalization, read_chip

    chip = manifest.Chip("Fixture_0", tmp_path / "s2.tif", tmp_path / "mask.tif")
    profile = dict(driver="GTiff", width=512, height=512, crs="EPSG:4326",
                   transform=rasterio.transform.from_origin(2, 1, .0001, .0001))
    base = np.broadcast_to(np.arange(512, dtype="int16"), (512, 512))
    raw = np.stack([base + band * 100 for band in range(1, 14)])
    raw[:, 0, 0] = -9999
    with rasterio.open(chip.image, "w", count=13, dtype="int16", nodata=-9999, **profile) as dst:
        dst.write(raw)
    mask = np.zeros((512, 512), dtype="int16")
    mask[:, 1] = -1
    mask[:, 2] = 1
    with rasterio.open(chip.label, "w", count=1, dtype="int16", nodata=-1, **profile) as dst:
        dst.write(mask, 1)
    bands = ["B4", "B3", "B2"]
    image, target = read_chip(chip, bands)
    np.testing.assert_allclose(image[:, 2, 0], [.04, .03, .02])
    assert target[0, 0] == -1 and target[0, 1] == -1 and target[0, 2] == 1
    stats = fit_normalization([chip], bands)
    np.testing.assert_allclose(stats["mean"], image[:, target != -1].mean(axis=1, dtype=np.float64))
    ds = FloodChips([chip], {"bands": bands}, stats)
    x, y, _ = ds[0]
    assert x[:, 0, 0].tolist() == [0., 0., 0.] and y[0, 0] == -1
