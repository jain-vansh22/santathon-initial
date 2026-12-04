"""Local-only RGB checkpoint registry and overlap-weighted tiled prediction."""

import hashlib
import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from threading import Lock

import numpy as np
import torch

WEIGHTS = Path(__file__).resolve().parent / "weights"
SMOKE_WARNING = "Synthetic smoke checkpoint. Predictions have no evaluated accuracy."
RGB_WARNING = ("This model was evaluated on Sentinel-2 reflectance. Rendered RGB uploads "
               "use a linear 0–0.30 reflectance approximation; their accuracy is unknown.")
_load_lock = Lock()


def starts(length, tile, stride):
    positions = list(range(0, length - tile + 1, stride))
    if positions[-1] != length - tile:
        positions.append(length - tile)
    return positions


@torch.inference_mode()
def tiled_probability(model, image, device, tile=256, overlap=64, batch_size=4, flip=False):
    """image is normalized CHW. Return a probability per original input pixel."""
    if not 0 <= overlap < tile or batch_size < 1:
        raise ValueError("Invalid inference overlap or batch size")
    _, height, width = image.shape
    margin = overlap // 2
    h, w = max(tile, height + 2 * margin), max(tile, width + 2 * margin)
    image = np.pad(image, ((0, 0), (margin, h - height - margin), (margin, w - width - margin)),
                   mode="edge")
    stride = tile - overlap
    points = [(y, x) for y in starts(h, tile, stride) for x in starts(w, tile, stride)]
    ramp = np.hanning(tile + 2)[1:-1]
    weight = np.maximum(np.outer(ramp, ramp), .001).astype(np.float32)
    total, weights = np.zeros((h, w), np.float32), np.zeros((h, w), np.float32)
    for offset in range(0, len(points), batch_size):
        group = points[offset:offset + batch_size]
        batch = torch.from_numpy(np.stack([image[:, y:y+tile, x:x+tile] for y, x in group])).to(device)
        probs = model(batch).sigmoid()
        if flip:
            probs = (probs + model(batch.flip([-1])).sigmoid().flip([-1])) / 2
        for (y, x), p in zip(group, probs[:, 0].float().cpu().numpy()):
            total[y:y+tile, x:x+tile] += p * weight
            weights[y:y+tile, x:x+tile] += weight
    return (total / weights)[margin:margin+height, margin:margin+width]


@dataclass
class Engine:
    model: torch.nn.Module
    mean: np.ndarray
    std: np.ndarray
    device: torch.device
    config: dict
    info: dict
    flip: bool

    def predict(self, rgb):
        # The app accepts rendered RGB. This explicit inverse linear stretch is
        # approximate for JPEGs with unknown tone curves and false-color imagery.
        factor = 1. if self.info["smoke"] else .30
        values = rgb.transpose(2, 0, 1).astype(np.float32) * (factor / 255.)
        data = (values - self.mean) / self.std
        size = self.config["tile_size"]
        return tiled_probability(self.model, data, self.device, size, size // 4,
                                 self.config["batch_size"], self.flip)


@lru_cache(maxsize=2)
def _load(path, signature, device_setting, allow_smoke, flip):
    # The caller supplies only the fixed local filename. Cache rejections too.
    try:
        from ml.models.unet import UNet, flood_unet

        ckpt = torch.load(path, map_location="cpu", weights_only=True)
        smoke = ckpt["smoke"]
        if type(smoke) is not bool or (smoke and not allow_smoke):
            raise ValueError("Synthetic or unmarked checkpoint is ineligible")
        config = ckpt["config"]
        if (config["task"] != "flood" or config["in_channels"] != 3 or config["num_classes"] != 1
                or ckpt["class_names"] != ["water"]):
            raise ValueError("App requires a three-channel binary flood checkpoint")
        if not smoke:
            evaluation = ckpt.get("evaluation") or {}
            if (config.get("bands") != ["B4", "B3", "B2"] or not ckpt.get("source_revision")
                    or not all(evaluation.get(k, {}).get("valid_pixels", 0) > 0
                               for k in ("validation", "test"))):
                raise ValueError("Requires an evaluated Sentinel-2 RGB checkpoint")
        threshold = config.get("threshold", .5)
        if not 0 < threshold < 1 or config["tile_size"] < 32 or config["tile_size"] % 32 or config["batch_size"] < 1:
            raise ValueError("Invalid probability threshold or tile settings")
        mean, std = (np.asarray(ckpt["normalization"][k], dtype=np.float32) for k in ("mean", "std"))
        if (mean.shape != (3,) or std.shape != (3,) or not np.isfinite(mean).all()
                or not np.isfinite(std).all() or (std <= 0).any()):
            raise ValueError("Invalid normalization statistics")
        device = torch.device(("cuda" if torch.cuda.is_available() else "cpu")
                              if device_setting == "auto" else device_setting)
        if device.type not in ("cpu", "cuda"):
            raise ValueError("FLOODLENS_DEVICE must be auto, cpu or cuda")
        model = UNet(3, 1) if smoke else flood_unet(config)
        model.load_state_dict(ckpt["state_dict"], strict=True)
        model.to(device).eval()
        with path.open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
        info = {"name": "Synthetic smoke U-Net" if smoke else f"U-Net ({config['encoder']})",
                "checkpoint_id": digest, "source_revision": ckpt.get("source_revision"),
                "available": True, "device": str(device), "smoke": smoke, "threshold": threshold,
                "flip_tta": flip, "evaluated_at": (ckpt.get("evaluation") or {}).get("evaluated_at")}
        return Engine(model, mean[:, None, None], std[:, None, None], device, config, info, flip), None
    except Exception as exc:
        return None, f"Local CNN unavailable: {type(exc).__name__}: {exc}"


def select(engine="auto", allow_smoke=False):
    if engine not in ("rules", "auto", "cnn"):
        raise ValueError("engine must be auto, cnn or rules")
    if engine == "rules":
        return None, []
    path = WEIGHTS / "flood_rgb.pt"
    model, reason = None, "No local evaluated RGB checkpoint installed."
    if path.is_file() and path.resolve().parent == WEIGHTS and not WEIGHTS.is_symlink():
        stat = path.stat()
        with _load_lock:
            model, reason = _load(path, (stat.st_ino, stat.st_size, stat.st_mtime_ns),
                                  os.getenv("FLOODLENS_DEVICE", "auto"), engine == "cnn" and allow_smoke,
                                  os.getenv("FLOODLENS_FLIP_TTA") == "1")
    if model is None and engine == "cnn":
        raise ValueError(reason)
    if model is not None:
        return model, [SMOKE_WARNING] if model.info["smoke"] else [RGB_WARNING]
    return None, [reason]


def metadata(model, warnings):
    rules = {"name": "Rules baseline", "available": True, "checkpoint_id": None}
    return {"selected": "cnn" if model else "rules", "device": str(model.device) if model else "cpu",
            "warnings": warnings, "engines": {"flood": model.info if model else rules,
                "cnn": model.info if model else {"available": False, "checkpoint_id": None},
                "landuse": {"name": "Rule-based estimate", "available": True, "checkpoint_id": None}}}
