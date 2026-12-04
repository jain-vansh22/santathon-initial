import json
from pathlib import Path
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parents[1]))
import model_engine


def test_rules_baseline_matches_zero_change_golden(monkeypatch):
    monkeypatch.setattr(
        model_engine,
        "_semantic_change",
        lambda before, after: np.zeros(before.value.shape, dtype=np.float32),
    )
    samples = Path(__file__).parents[1] / "samples"
    golden = json.loads((Path(__file__).parent / "golden_stats.json").read_text())
    for scene, prefix, scale in (("kerala", "kl", 120.0), ("sutlej", "st", 80.0)):
        with Image.open(samples / f"{prefix}-before.jpg") as before:
            with Image.open(samples / f"{prefix}-after.jpg") as after:
                stats = model_engine.analyze_flood_pair(before, after, scale, selection=(None, []))["stats"]
        stats.pop("inference_time_sec")
        assert stats == golden[scene]
