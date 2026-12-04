"""Verified v1.1 hand-labeled split identities and local layout (stdlib only)."""

import base64
import csv
import hashlib
import re
from dataclasses import dataclass
from pathlib import Path

BUCKET = "sen1floods11"
HAND = Path("v1.1/data/flood_events/HandLabeled")
SPLITS = Path("v1.1/splits/flood_handlabeled")
# md5Hash values from the official GCS object listing, including original line endings.
OFFICIAL = {
    "train": ("flood_train_data.csv", "LlaQkQPhCA4jkpVnOF6icQ=="),
    "validation": ("flood_valid_data.csv", "Ncty4Axvu6bWSxQtr27XOw=="),
    "test": ("flood_test_data.csv", "6bLjqClk1I3fHkUO2dR0Nw=="),
}


@dataclass(frozen=True)
class Chip:
    key: str
    image: Path
    label: Path


def manifests(root: Path, *, check_files=True):
    splits, seen = {}, set()
    for split, (filename, checksum) in OFFICIAL.items():
        path = root / SPLITS / filename
        digest = base64.b64encode(hashlib.md5(path.read_bytes()).digest()).decode()
        if digest != checksum:
            raise ValueError(f"{path}: bytes differ from the official GCS split")
        chips = []
        with path.open(newline="") as stream:
            for line, row in enumerate(csv.reader(stream), 1):
                if not row:
                    continue
                match = re.fullmatch(r"([A-Za-z0-9-]+_\d+)_S1Hand\.tif", row[0].strip())
                if not match:
                    raise ValueError(f"{path}:{line}: unexpected chip name {row[0]!r}")
                key = match[1]
                label = f"{key}_LabelHand.tif"
                if len(row) != 2 or row[1].strip() != label or key in seen:
                    raise ValueError(f"{path}:{line}: mismatched pair or duplicate chip {key}")
                chip = Chip(key, root / HAND / "S2Hand" / f"{key}_S2Hand.tif",
                            root / HAND / "LabelHand" / label)
                if check_files:
                    for required in (chip.image, chip.label):
                        if not required.is_file():
                            raise FileNotFoundError(required)
                chips.append(chip)
                seen.add(key)
        splits[split] = chips
    return splits
