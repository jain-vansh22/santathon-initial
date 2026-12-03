"""Train the U-Net smoke pipeline; real geospatial data loading is a team TODO."""

import argparse
import csv
import json
import random
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import torch
from torch.nn import functional as F
import yaml

from ml.models.unet import UNet


def synthetic_batch(batch: int, channels: int, edge: int, device: torch.device):
    images = torch.rand(batch, channels, edge, edge, device=device)
    labels = (images[:, :1] > 0.5).float()
    return images, labels


def train(config_path: Path, smoke: bool = False, run_name: str | None = None):
    config = yaml.safe_load(config_path.read_text())
    seed = int(config["seed"])
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model = UNet(int(config["in_channels"]), int(config["num_classes"])).to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=float(config["learning_rate"]))
    steps = 2 if smoke else 0
    if not smoke:
        raise SystemExit("Real training requires the documented region-split GeoTIFF dataset loader; no data is downloaded.")
    model.train()
    history = []
    for step in range(steps):
        image, mask = synthetic_batch(2, int(config["in_channels"]), 32, device)
        logits = model(image)
        bce = F.binary_cross_entropy_with_logits(logits, mask)
        probability = logits.sigmoid()
        dice = 1 - (2 * (probability * mask).sum() + 1) / (probability.sum() + mask.sum() + 1)
        loss = bce + dice
        optimizer.zero_grad(set_to_none=True)
        loss.backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        optimizer.step()
        history.append({"step": step + 1, "loss": float(loss.detach().cpu())})
    name = run_name or ("smoke-" + datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ"))
    output = Path("ml/artifacts") / name
    output.mkdir(parents=True, exist_ok=True)
    torch.save({"state_dict": model.cpu().state_dict(), "config": config,
                "normalization": {"mean": [0.5] * config["in_channels"], "std": [0.29] * config["in_channels"]},
                "class_names": config["class_names"], "smoke": True}, output / "best.pt")
    with (output / "history.csv").open("w", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=["step", "loss"])
        writer.writeheader()
        writer.writerows(history)
    (output / "metrics.json").write_text(json.dumps({
        "smoke": True, "evaluation": None,
        "note": "Synthetic smoke run only; these values are not model evaluation metrics.",
        "dataset": "synthetic smoke data", "created_at": datetime.now(timezone.utc).isoformat(),
    }, indent=2) + "\n")
    return output


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", required=True, type=Path)
    parser.add_argument("--smoke", action="store_true")
    parser.add_argument("--run-name")
    args = parser.parse_args()
    print(train(args.config, args.smoke, args.run_name))


if __name__ == "__main__":
    main()
