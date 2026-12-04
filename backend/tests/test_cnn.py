"""No weights or satellite data are downloaded by these tests."""
import base64
from io import BytesIO
from pathlib import Path
import sys

from fastapi.testclient import TestClient
import numpy as np
from PIL import Image
import pytest
import torch

sys.path.insert(0, str(Path(__file__).parents[1]))
import main
from ml.models import unet

cnn = main.model_engine.cnn_engine


class FirstChannel(torch.nn.Module):
    def forward(self, batch):
        return batch[:, :1]


@pytest.mark.parametrize("shape", [(1, 1), (11, 47), (65, 67), (32, 32)])
def test_tiles_blend_without_losing_edges(shape):
    values = np.random.default_rng(1).normal(size=(3, *shape)).astype(np.float32)
    expected = torch.from_numpy(values[0]).sigmoid().numpy()
    actual = cnn.tiled_probability(FirstChannel(), values, "cpu", 32, 10, 3, flip=True)
    np.testing.assert_allclose(actual, expected, atol=2e-7)


@pytest.fixture
def registry(monkeypatch, tmp_path):
    monkeypatch.setattr(cnn, "WEIGHTS", tmp_path)
    monkeypatch.setenv("FLOODLENS_DEVICE", "cpu")
    monkeypatch.setattr(unet, "flood_unet", lambda config: FirstChannel())
    main._preset_cache.clear()
    return tmp_path / "flood_rgb.pt"


def checkpoint(smoke=False):
    return {"smoke": smoke, "config": {"bands": ["B4", "B3", "B2"], "class_names": ["water"],
            "encoder": "stub", "task": "flood", "in_channels": 3, "num_classes": 1, "tile_size": 32,
            "batch_size": 2, "threshold": .5}, "state_dict": {}, "source_revision": "test-fixture",
            "class_names": ["water"], "normalization": {"mean": [.1]*3, "std": [.1]*3},
            "evaluation": {"test": {"valid_pixels": 1}, "validation": {"valid_pixels": 1}}}


def test_registry_fallback_and_explicit_smoke(registry, monkeypatch):
    assert cnn.select()[0] is None
    registry.write_bytes(b"invalid")
    assert cnn.select()[0] is None
    ckpt = checkpoint(True)
    torch.save(ckpt, registry)
    monkeypatch.setattr(unet, "UNet", lambda *_: FirstChannel())
    assert cnn.select(allow_smoke=True)[0] is None
    with TestClient(main.app) as client:
        assert client.get("/api/engines").json()["selected"] == "rules"
        assert client.post("/api/analyze/preset/sutlej?engine=cnn").status_code == 400
        result = client.post("/api/analyze/preset/sutlej?engine=cnn&allow_smoke=true").json()
        assert result["engines"]["flood"]["smoke"] and cnn.SMOKE_WARNING in result["warnings"]
    ckpt = checkpoint()
    ckpt["evaluation"] = None
    torch.save(ckpt, registry)
    assert cnn.select()[0] is None
    ckpt = checkpoint()
    ckpt["config"]["bands"] = ["B2", "B3", "B8"]
    torch.save(ckpt, registry)
    assert cnn.select()[0] is None


def png(array):
    stream = BytesIO()
    Image.fromarray(array).save(stream, "PNG")
    return stream.getvalue()


def alpha(uri):
    with Image.open(BytesIO(base64.b64decode(uri.split(",")[1]))) as im:
        return np.array(im)[..., 3]


def test_auto_upload_masks_before_water_and_both_clouds(registry):
    torch.save(checkpoint(), registry)
    pre = np.zeros((50, 65, 3), np.uint8)
    post = pre.copy()
    pre[:, :10, 0] = 180
    post[:, :, 0] = 180
    pre[:10, 30:50] = 255
    post[35:, 30:50] = 255
    with TestClient(main.app) as client:
        meta = client.get("/api/engines").json()
        assert meta["selected"] == "cnn" and meta["device"] == "cpu"
        body = client.post("/api/analyze/upload", files={
            "pre_image": ("before.png", png(pre)), "post_image": ("after.png", png(post))}).json()
    assert body["engine_used"] == "cnn" and body["engines"]["flood"] == meta["engines"]["flood"]
    assert len(body["engines"]["flood"]["checkpoint_id"]) == 64
    assert {"images", "meters_per_pixel", "imagery_mode_used", "stats", "legend", "overlays",
            "preset_id", "name", "warnings"} <= body.keys()
    water = alpha(body["overlays"]["flood_overlay"])
    assert water[20, 20] and not water[20, 5] and not water[5, 40] and not water[40, 40]
    uncertainty = alpha(body["overlays"]["uncertainty_overlay"])
    assert uncertainty[20, 20] and not uncertainty[5, 40]
