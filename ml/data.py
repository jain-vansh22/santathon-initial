"""Read aligned native-grid Sen1Floods11 chips and normalize valid observations."""

import random

import numpy as np
import rasterio
import torch
from torch.utils.data import Dataset

BANDS = ("B1", "B2", "B3", "B4", "B5", "B6", "B7", "B8", "B8A", "B9", "B10", "B11", "B12")


def read_chip(chip, bands):
    indices = [BANDS.index(name) + 1 for name in bands]
    with rasterio.open(chip.image) as image, rasterio.open(chip.label) as label:
        if (image.count != 13 or image.shape != (512, 512)
                or not set(image.dtypes) <= {"int16", "uint16"}):
            raise ValueError(f"{chip.image}: expected a 13-band 512x512 integer S2 chip, got "
                             f"{image.count}, {image.shape}, {image.dtypes}")
        if (label.count != 1 or label.shape != image.shape
                or label.dtypes[0] not in {"int8", "int16", "int32"}
                or image.crs is None or image.crs != label.crs
                or not image.transform.almost_equals(label.transform, precision=1e-9)):
            raise ValueError(f"{chip.label}: invalid label format or grid mismatch")
        raw = image.read(indices, masked=True)
        mask = label.read(1, masked=True).astype("int32").filled(-1)
    if not np.isin(mask, (-1, 0, 1)).all():
        raise ValueError(f"{chip.label}: unexpected class code")
    available = ~np.ma.getmaskarray(raw).any(axis=0) & (raw.data >= 0).all(axis=0)
    x = raw.data.astype(np.float32) / 10000
    x[:, ~available] = np.nan
    mask[~available] = -1
    return x, mask


def fit_normalization(train_chips, bands):
    total = np.zeros(len(bands), dtype=np.float64)
    squares = np.zeros_like(total)
    count = 0
    for chip in train_chips:
        x, mask = read_chip(chip, bands)
        values = x[:, mask != -1].astype(np.float64)
        total += values.sum(1)
        squares += np.square(values).sum(1)
        count += values.shape[1]
    if not count:
        raise ValueError("No valid training pixels")
    mean = total / count
    std = np.sqrt(np.maximum(squares / count - mean ** 2, 0.0))
    if np.any(std <= 0):
        raise ValueError("A selected band has zero training variance")
    return {"mean": mean.tolist(), "std": std.tolist(), "pixels": count}


class FloodChips(Dataset):
    def __init__(self, chips, config, stats, augment=False):
        self.chips = chips
        self.bands = config["bands"]
        self.mean = np.asarray(stats["mean"], dtype=np.float32)[:, None, None]
        self.std = np.asarray(stats["std"], dtype=np.float32)[:, None, None]
        self.crop = config["tile_size"] if augment else None

    def __len__(self):
        return len(self.chips)

    def __getitem__(self, index):
        chip = self.chips[index]
        x, mask = read_chip(chip, self.bands)
        x = np.nan_to_num((x - self.mean) / self.std)
        if self.crop:
            row, col = (random.randint(0, n - self.crop) for n in mask.shape)
            window = np.s_[row:row + self.crop, col:col + self.crop]
            x, mask = x[:, window[0], window[1]], mask[window]
            k = random.randrange(4)
            x, mask = np.rot90(x, k, axes=(1, 2)), np.rot90(mask, k)
            if random.random() < 0.5:
                x, mask = x[:, :, ::-1], mask[:, ::-1]
        return torch.from_numpy(x.copy()), torch.from_numpy(mask.copy()), chip.key
