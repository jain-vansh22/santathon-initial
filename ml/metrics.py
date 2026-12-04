"""Water-class micro metrics. Rows are reference, columns are prediction."""

import numpy as np


def confusion(labels, water):
    valid = labels != -1
    return np.bincount(2 * labels[valid].astype(np.int64) + water[valid],
                       minlength=4).reshape(2, 2)


def scores(matrix):
    tn, fp, fn, tp = map(int, matrix.ravel())

    def ratio(num, den):
        return num / den if den else None

    return {"iou": ratio(tp, tp + fp + fn), "f1": ratio(2 * tp, 2 * tp + fp + fn),
            "precision": ratio(tp, tp + fp), "recall": ratio(tp, tp + fn),
            "confusion_matrix": matrix.tolist(), "valid_pixels": tn + fp + fn + tp}


def ndwi_otsu(green, nir):
    """Per-chip Otsu on finite observations; no labels enter threshold fitting."""
    denom = green + nir
    ndwi = np.divide(green - nir, denom, out=np.zeros_like(green), where=denom != 0)
    values = ndwi[np.isfinite(ndwi)]
    threshold = 0.
    if values.size and values.min() != values.max():
        hist, edges = np.histogram(values, bins=256, range=(-1., 1.))
        centers = (edges[1:] + edges[:-1]) / 2
        count = hist.cumsum()[:-1]
        right = hist.sum() - count
        sums = (centers * hist).cumsum()
        between = np.divide((sums[-1] * count - sums[:-1] * hist.sum()) ** 2,
                            count * right, out=np.zeros_like(sums[:-1]), where=count * right > 0)
        threshold = edges[between.argmax() + 1]
        return ndwi >= threshold
    return ndwi > threshold
