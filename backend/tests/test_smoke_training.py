from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).parents[2]))
from ml.train import train


def test_two_step_smoke_run_writes_marked_artifacts(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    config = Path(__file__).parents[2] / "ml/configs/flood_rgb.yaml"
    result = train(config, smoke=True, run_name="test-smoke")
    assert (result / "best.pt").is_file()
    assert (result / "history.csv").is_file()
    assert '"smoke": true' in (result / "metrics.json").read_text()
