"""Train a binary optical water U-Net or run the isolated synthetic smoke test."""

import argparse
import csv
import json
import random
import hashlib
import os
import subprocess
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


def smoke_train(config, device, output):
    model = UNet(config["in_channels"], config["num_classes"]).to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=config["learning_rate"])
    model.train()
    history = []
    for step in range(2):
        image, mask = synthetic_batch(2, int(config["in_channels"]), 32, device)
        logits = model(image)
        bce = F.binary_cross_entropy_with_logits(logits, mask.expand_as(logits))
        probability = logits.sigmoid()
        dice = 1 - (2 * (probability * mask).sum() + 1) / (probability.sum() + mask.sum() + 1)
        loss = bce + dice
        optimizer.zero_grad(set_to_none=True)
        loss.backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        optimizer.step()
        history.append({"step": step + 1, "loss": float(loss.detach().cpu())})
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


def source_revision():
    root = Path(__file__).resolve().parents[1]
    rev = subprocess.run(["git", "-C", str(root), "rev-parse", "HEAD"], text=True,
                         capture_output=True)
    # Include a source digest even for local edits or a standalone Kaggle snapshot.
    digest = hashlib.sha256()
    files = sorted((root / "ml").rglob("*.py")) + sorted((root / "ml/configs").glob("*.yaml"))
    for file in files:
        digest.update(file.relative_to(root).as_posix().encode() + b"\0" + file.read_bytes())
    return f"{rev.stdout.strip() or 'snapshot'}+ml.{digest.hexdigest()}"


def masked_loss(logits, labels):
    valid = labels != -1
    scores = logits[:, 0].float()[valid]
    targets = labels[valid].float()
    probs = scores.sigmoid()
    dice = 1 - (2 * (probs * targets).sum() + 1) / (probs.sum() + targets.sum() + 1)
    return F.binary_cross_entropy_with_logits(scores, targets) + dice


def train(config_path, smoke=False, run_name=None, data=None, defer_evaluation=False):
    config = yaml.safe_load(Path(config_path).read_text())
    seed = config["seed"]
    random.seed(seed)
    np.random.seed(seed)
    os.environ.setdefault("CUBLAS_WORKSPACE_CONFIG", ":4096:8")
    torch.manual_seed(seed)
    torch.backends.cudnn.benchmark = False
    torch.backends.cudnn.deterministic = True
    torch.use_deterministic_algorithms(True, warn_only=True)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    now = datetime.now(timezone.utc)
    name = run_name or ("smoke-" if smoke else "flood-") + now.strftime("%Y%m%dT%H%M%SZ")
    if not name or Path(name).name != name or name in {".", ".."}:
        raise ValueError("Use a single directory name for --run-name")
    output = Path("ml/artifacts") / name
    if smoke:
        output.mkdir(parents=True, exist_ok=False)
        return smoke_train(config, device, output)
    if data is None:
        raise ValueError("Real training requires --data pointing to the official dataset root")

    from torch.utils.data import DataLoader
    from ml.data import BANDS, FloodChips, fit_normalization
    from ml.evaluate import evaluate, measure
    from ml.manifest import manifests
    from ml.models.unet import flood_unet

    bands = config.get("bands", [])
    if (config["task"] != "flood" or config["num_classes"] != 1 or config["ignore_index"] != -1
            or not bands or not set(bands) <= set(BANDS) or len(set(bands)) != len(bands)
            or len(bands) != config["in_channels"] or config["class_names"] != ["water"]
            or not 0 < config["threshold"] < 1 or not 32 <= config["tile_size"] <= 512
            or config["tile_size"] % 32 or min(config["epochs"], config["patience"], config["batch_size"]) < 1
            or config["workers"] < 0 or config["encoder_weights"] not in (None, "imagenet")):
        raise ValueError("Invalid binary flood configuration, bands, or training dimensions")
    splits = manifests(Path(data))
    output.mkdir(parents=True, exist_ok=False)
    print(f"Fitting {bands} normalization on {len(splits['train'])} training chips", flush=True)
    stats = fit_normalization(splits["train"], bands)
    training = FloodChips(splits["train"], config, stats, augment=True)
    validation = FloodChips(splits["validation"], config, stats)
    loader = DataLoader(training, batch_size=config["batch_size"], shuffle=True,
                        generator=torch.Generator().manual_seed(seed), num_workers=config["workers"])
    model = flood_unet(config, initialize_encoder=True).to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=config["learning_rate"])
    scheduler = torch.optim.lr_scheduler.ReduceLROnPlateau(optimizer, mode="max", patience=2)
    amp = device.type == "cuda"
    scaler = torch.amp.GradScaler("cuda", enabled=amp)
    revision = source_revision()
    best, best_epoch = -1., 0
    with (output / "history.csv").open("w", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(["epoch", "train_loss", "validation_iou", "learning_rate"])
        for epoch in range(1, config["epochs"] + 1):
            model.train()
            total_loss, steps = 0., 0
            for x, y, _ in loader:
                if not (y != -1).any():
                    continue
                optimizer.zero_grad(set_to_none=True)
                with torch.autocast(device.type, enabled=amp):
                    logits = model(x.to(device))
                loss = masked_loss(logits, y.to(device))
                if not torch.isfinite(loss):
                    raise FloatingPointError("Nonfinite training loss")
                scaler.scale(loss).backward()
                scaler.unscale_(optimizer)
                torch.nn.utils.clip_grad_norm_(model.parameters(), 1.)
                scaler.step(optimizer)
                scaler.update()
                total_loss += loss.item()
                steps += 1
            if not steps:
                raise ValueError("No labeled training crops in this epoch")
            metric, _ = measure(model, validation, config, device)
            iou = metric["iou"]
            if iou is None:
                raise ValueError("Validation water IoU is undefined")
            writer.writerow([epoch, total_loss / steps, iou, optimizer.param_groups[0]["lr"]])
            stream.flush()
            print(f"Epoch {epoch}: loss={total_loss / steps:.5f} validation IoU={iou:.5f}", flush=True)
            scheduler.step(iou)
            if iou > best:
                best, best_epoch = iou, epoch
                torch.save({"state_dict": model.state_dict(), "config": config, "normalization": stats,
                            "class_names": config["class_names"], "source_revision": revision,
                            "run_date": now.isoformat(), "smoke": False, "evaluation": None,
                            "epoch": epoch}, output / "best.tmp")
                (output / "best.tmp").replace(output / "best.pt")
            elif epoch - best_epoch >= config["patience"]:
                break
    if not defer_evaluation:
        del model, optimizer, logits, loss, scheduler
        evaluate(output, Path(data))
    return output


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", required=True, type=Path)
    parser.add_argument("--smoke", action="store_true")
    parser.add_argument("--run-name")
    parser.add_argument("--data", type=Path)
    parser.add_argument("--defer-evaluation", action="store_true",
                        help="Run ml.evaluate separately after model selection")
    args = parser.parse_args()
    print(train(args.config, args.smoke, args.run_name, args.data, args.defer_evaluation))


if __name__ == "__main__":
    main()
