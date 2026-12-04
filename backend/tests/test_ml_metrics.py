from pathlib import Path
import sys

import numpy as np
import torch

sys.path.insert(0, str(Path(__file__).parents[2]))
from ml.metrics import confusion, ndwi_otsu, scores
from ml.train import masked_loss


def test_ignored_pixels_have_zero_gradient_and_do_not_affect_counts():
    y = torch.tensor([[[0, 1, -1]]])
    logits = torch.zeros(1, 1, 1, 3, requires_grad=True)
    masked_loss(logits, y).backward()
    assert logits.grad.flatten()[2] == 0
    matrix = confusion(y.numpy(), np.array([[[False, True, True]]]))
    assert matrix.tolist() == [[1, 0], [0, 1]] and scores(matrix)["iou"] == 1


def test_ndwi_uses_raw_bands_and_handles_invalid_observations():
    green = np.array([.2, .1, np.nan])
    nir = np.array([.1, .2, np.nan])
    assert ndwi_otsu(green, nir).tolist() == [True, False, False]
