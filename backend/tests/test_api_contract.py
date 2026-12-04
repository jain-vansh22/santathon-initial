from pathlib import Path
import sys

from fastapi.testclient import TestClient
import numpy as np

sys.path.insert(0, str(Path(__file__).parents[1]))
import main
import model_engine


def test_offline_health_and_metrics_routes(monkeypatch, tmp_path):
    monkeypatch.setattr(main, "_ARTIFACTS", tmp_path)
    monkeypatch.setattr(model_engine.cnn_engine, "WEIGHTS", tmp_path)
    with TestClient(main.app) as client:
        assert client.get("/api/health").json() == {"status": "ok"}
        assert client.get("/api/metrics").json() == []
        assert client.get("/api/engines").json()["selected"] == "rules"


def test_preset_keeps_legacy_fields_and_reports_rules(monkeypatch):
    monkeypatch.setattr(
        model_engine,
        "_semantic_change",
        lambda before, after: np.zeros(before.value.shape, dtype=np.float32),
    )
    main._preset_cache.clear()
    with TestClient(main.app) as client:
        response = client.post("/api/analyze/preset/kerala?engine=rules")
    assert response.status_code == 200
    body = response.json()
    assert {"preset_id", "name", "meters_per_pixel", "images", "imagery_mode_used",
            "stats", "legend", "overlays"} <= body.keys()
    assert body["engine_used"] == "rules"
    assert body["engines"]["landuse"]["name"] == "Rule-based estimate"
