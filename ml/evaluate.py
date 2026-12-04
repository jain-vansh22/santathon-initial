"""Evaluate the frozen validation-selected model on complete official chips."""

import argparse
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from PIL import Image
import torch
from torch.utils.data import DataLoader

from ml.manifest import OFFICIAL, manifests
from ml.metrics import confusion, ndwi_otsu, scores
from ml.models.unet import flood_unet


def save_example(folder, key, raw, bands, labels, predicted):
    if all(b in bands for b in ("B4", "B3", "B2")):
        rgb = raw[[bands.index(b) for b in ("B4", "B3", "B2")]]
    else:
        rgb = np.repeat(raw[:1], 3, axis=0)
    panels = [(np.clip(np.nan_to_num(rgb) / .30, 0, 1) * 255).astype("uint8").transpose(1, 2, 0)]
    for water in (labels == 1, predicted):
        panel = np.zeros((*labels.shape, 3), dtype=np.uint8)
        panel[water] = [26, 150, 235]
        panel[labels == -1] = [160, 160, 160]
        panels.append(panel)
    folder.mkdir(exist_ok=True)
    Image.fromarray(np.concatenate(panels, axis=1)).save(folder / f"{key}.png")


@torch.inference_mode()
def measure(model, dataset, config, device, *, comparisons=False, samples=None):
    from ml.data import read_chip

    model.eval()
    matrix = np.zeros((2, 2), dtype=np.int64)
    dry, otsu = np.zeros_like(matrix), np.zeros_like(matrix)
    bands = config["bands"]
    use_ndwi = comparisons and {"B3", "B8"} <= set(bands)
    loader = DataLoader(dataset, batch_size=config["batch_size"], num_workers=config["workers"])
    index = 0
    for x, labels, keys in loader:
        water = (model(x.to(device)).sigmoid()[:, 0] > config["threshold"]).cpu().numpy()
        for mask, prediction, key in zip(labels.numpy(), water, keys):
            matrix += confusion(mask, prediction)
            if comparisons:
                dry += confusion(mask, np.zeros_like(prediction))
            illustrate = samples is not None and index < 3
            if use_ndwi or illustrate:
                raw, _ = read_chip(dataset.chips[index], bands)
                if use_ndwi:
                    baseline = ndwi_otsu(raw[bands.index("B3")], raw[bands.index("B8")])
                    otsu += confusion(mask, baseline)
                if illustrate:
                    save_example(samples, key, raw, bands, mask, prediction)
            index += 1
    baselines = {}
    if comparisons:
        baselines["always_dry"] = scores(dry)
        baselines["ndwi_otsu"] = scores(otsu) if use_ndwi else {"skipped": "Requires B3 and B8"}
        baselines["app_change_rules"] = {"skipped": "Each labeled chip represents a single date"}
    return scores(matrix), baselines


def evaluate(run, data):
    from ml.data import FloodChips

    path = run / "best.pt"
    ckpt = torch.load(path, weights_only=True, map_location="cpu")
    if ckpt.get("smoke") is not False:
        raise ValueError("Evaluation requires a real training checkpoint")
    config = ckpt["config"]
    splits = manifests(data)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model = flood_unet(config)
    model.load_state_dict(ckpt["state_dict"], strict=True)
    model.to(device)
    report = {"smoke": False, "dataset": config["dataset"], "bands": config["bands"],
              "threshold": config["threshold"], "run": run.name, "best_epoch": ckpt["epoch"],
              "source_revision": ckpt["source_revision"], "run_date": ckpt["run_date"],
              "evaluated_at": datetime.now(timezone.utc).isoformat(),
              "matrix_order": "rows=true, columns=predicted; dry=0, water=1",
              "splits": {k: {"chips": len(v), "file": OFFICIAL[k][0], "gcs_md5": OFFICIAL[k][1]}
                         for k, v in splits.items()}}
    for split in ("validation", "test"):
        ds = FloodChips(splits[split], config, ckpt["normalization"])
        print(f"Evaluating {len(ds)} full {split} chips on {device}", flush=True)
        metric, baselines = measure(model, ds, config, device, comparisons=split == "test",
                                    samples=run / "samples" if split == "test" else None)
        if not metric["valid_pixels"]:
            raise ValueError(f"{split} has no valid observations")
        report[split] = metric
    report["test_baselines"] = baselines
    # Mark deployable only after both passes and visualizations succeed.
    ckpt["evaluation"] = {k: report[k] for k in ("validation", "test", "evaluated_at", "splits")}
    torch.save(ckpt, run / "evaluated.tmp")
    (run / "evaluated.tmp").replace(path)
    with path.open("rb") as stream:
        report["checkpoint_sha256"] = hashlib.file_digest(stream, "sha256").hexdigest()
    tmp = run / "metrics.tmp"
    tmp.write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
    tmp.replace(run / "metrics.json")
    print(f"Held-out results: {run / 'metrics.json'}", flush=True)
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run", type=Path, required=True)
    parser.add_argument("--data", type=Path, required=True)
    args = parser.parse_args()
    evaluate(args.run, args.data)
