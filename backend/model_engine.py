"""CPU flood and land-use mapping for co-registered RGB satellite images.

Optional local CNN for water. Rules can use cached DINOv2 change features.
Land-use classes are spectral and texture estimates from rendered imagery.
"""

from __future__ import annotations

import base64
import json
import math
import os
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path
from threading import Lock
from time import perf_counter
from typing import TYPE_CHECKING

import cv2
import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image, ImageOps

if __package__:
    from . import cnn_engine
else:
    # Preserve the original "cd backend && uvicorn main:app" entry point.
    import sys
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    import cnn_engine

if TYPE_CHECKING:
    from transformers import BaseImageProcessor, PreTrainedModel


_MODEL_ID = "facebook/dinov2-small"
_ANALYSIS_EDGE = 512
_MODEL_EDGE = 224
_MIN_FLOOD_PIXELS = 40
_MODES = ("auto", "false_color", "true_color_turbid")

_LAND_CLASSES = (
    ("Permanent Water", "#2449AD"),
    ("Urban / Built-up", "#DC79B7"),
    ("Agriculture / Cropland", "#A3D654"),
    ("Dense Vegetation", "#19865B"),
    ("Bareland / Other", "#D9AB75"),
)
_WATER, _URBAN, _CROPLAND, _VEGETATION, _BARELAND = range(len(_LAND_CLASSES))
_CLOUD = 255
_FLOOD_COLOR = "#00E5FF"
_CRITICAL_COLOR = "#FF2A55"
_MODEL_LOCK = Lock()
_model_bundle: tuple[BaseImageProcessor, PreTrainedModel] | None = None

_CLOUD_KERNEL = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
_MASK_KERNEL = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))


@dataclass(frozen=True, slots=True)
class _Scene:
    rgb: np.ndarray
    hue: np.ndarray
    saturation: np.ndarray
    value: np.ndarray
    lightness: np.ndarray
    lab_a: np.ndarray
    lab_b: np.ndarray
    texture: np.ndarray
    chroma_texture: np.ndarray
    cloud: np.ndarray


def _get_model() -> tuple[BaseImageProcessor, PreTrainedModel]:
    global _model_bundle
    with _MODEL_LOCK:
        if _model_bundle is None:
            from transformers import AutoImageProcessor, AutoModel

            allow_download = os.getenv("FLOODLENS_ALLOW_DOWNLOAD") == "1"
            processor = AutoImageProcessor.from_pretrained(
                _MODEL_ID, use_fast=False, local_files_only=not allow_download
            )
            model = AutoModel.from_pretrained(
                _MODEL_ID, use_safetensors=True, use_kernels=False,
                local_files_only=not allow_download,
            )
            model.to(device="cpu").eval()
            _model_bundle = processor, model
        return _model_bundle


def _oriented_rgb(image: Image.Image) -> Image.Image:
    if image.getexif().get(274, 1) in range(2, 9):
        image = ImageOps.exif_transpose(image)
    return image if image.mode == "RGB" else image.convert("RGB")


def _fit_size(width: int, height: int, max_edge: int) -> tuple[int, int]:
    scale = min(1.0, max_edge / max(width, height))
    return max(1, round(width * scale)), max(1, round(height * scale))


def _prepare_pair(
    pre_img: Image.Image, post_img: Image.Image
) -> tuple[Image.Image, Image.Image]:
    pre, post = _oriented_rgb(pre_img), _oriented_rgb(post_img)
    size = _fit_size(*pre.size, _ANALYSIS_EDGE)
    return (
        pre.resize(size, Image.Resampling.LANCZOS, reducing_gap=3.0),
        post.resize(size, Image.Resampling.LANCZOS, reducing_gap=3.0),
    )


def _box_mean(values: np.ndarray, size: int) -> np.ndarray:
    return cv2.blur(values, (size, size), borderType=cv2.BORDER_REFLECT_101)


def _local_std(values: np.ndarray, size: int) -> np.ndarray:
    mean = _box_mean(values, size)
    variance = _box_mean(values * values, size) - mean * mean
    return np.sqrt(np.maximum(variance, 0.0))


def _scene(image: Image.Image) -> _Scene:
    rgb = np.asarray(image)
    red, green, blue = rgb.astype(np.int16).transpose(2, 0, 1)
    hue, saturation, value = cv2.split(cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV))
    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
    lightness, lab_a, lab_b = cv2.split(lab)
    texture, a_std, b_std = cv2.split(_local_std(lab, 5))

    bright_neutral = (value >= 152) & (lightness >= 146) & (saturation <= 40)
    bright_cyan = (
        (green >= 174) & (blue >= 174) & (red >= 115) & (saturation <= 118)
        & (green >= red + 11) & (blue >= green - 17)
    )
    cloud = cv2.dilate((bright_neutral | bright_cyan).astype(np.uint8), _CLOUD_KERNEL)
    return _Scene(
        rgb, hue, saturation, value, lightness, lab_a, lab_b,
        texture, np.maximum(a_std, b_std), cloud.astype(bool),
    )


def _detect_mode(pre: _Scene, post: _Scene) -> str:
    for scene in (pre, post):
        red, green, blue = scene.rgb.astype(np.int16).transpose(2, 0, 1)
        clear = ~scene.cloud
        clear_count = max(1, np.count_nonzero(clear))
        vivid_green = (green >= 85) & (green - np.maximum(red, blue) >= 32)
        deep_blue = (blue >= 40) & (blue >= red + 28) & (blue >= green + 22) & (red <= 50)
        green_fraction = np.count_nonzero(clear & vivid_green) / clear_count
        blue_fraction = np.count_nonzero(clear & deep_blue) / clear_count
        if blue_fraction >= 0.045 or green_fraction >= 0.16:
            return "false_color"
        if green_fraction >= 0.055 and blue_fraction >= 0.008:
            return "false_color"
    return "true_color_turbid"


def _guided_change(score: np.ndarray, lightness: np.ndarray) -> np.ndarray:
    guide = lightness / 255.0
    mean_guide = _box_mean(guide, 9)
    mean_score = _box_mean(score, 9)
    covariance = _box_mean(guide * score, 9) - mean_guide * mean_score
    variance = _box_mean(guide * guide, 9) - mean_guide * mean_guide
    slope = covariance / (np.maximum(variance, 0.0) + 0.0015)
    intercept = mean_score - slope * mean_guide
    refined = _box_mean(slope, 9) * guide + _box_mean(intercept, 9)
    return np.clip(refined, 0.0, 2.0)


@torch.no_grad()
def _semantic_change(pre: _Scene, post: _Scene) -> np.ndarray:
    processor, model = _get_model()
    height, width = pre.value.shape
    stride = int(model.config.patch_size)
    target_width, target_height = _fit_size(width, height, _MODEL_EDGE)
    patch_cols = max(1, round(target_width / stride))
    patch_rows = max(1, round(target_height / stride))
    model_size = patch_cols * stride, patch_rows * stride
    interpolation = cv2.INTER_AREA if max(model_size) <= max(width, height) else cv2.INTER_LINEAR
    frames = [
        cv2.resize(scene.rgb, model_size, interpolation=interpolation)
        for scene in (pre, post)
    ]
    inputs = processor(images=frames, return_tensors="pt", do_resize=False, do_center_crop=False)
    tokens = model(pixel_values=inputs["pixel_values"].to("cpu")).last_hidden_state[:, 1:]
    patches = tokens.transpose(1, 2).reshape(2, -1, patch_rows, patch_cols)

    # Compare interpolated embeddings on a dense grid before projecting the
    # scalar distance to the image. This bounds CPU memory by the patch grid.
    dense_size = min(height, patch_rows * 4), min(width, patch_cols * 4)
    dense = F.interpolate(patches, size=dense_size, mode="bilinear", align_corners=False)
    distance = (1.0 - F.cosine_similarity(dense[0], dense[1], dim=0)).float().numpy()
    score = cv2.resize(distance, (width, height), interpolation=cv2.INTER_LINEAR)
    return _guided_change(score, post.lightness)


def _false_color_water(scene: _Scene) -> np.ndarray:
    red, green, blue = scene.rgb.astype(np.int16).transpose(2, 0, 1)
    dark_blue = (
        (scene.lightness <= 91) & (green <= 86)
        & (blue >= green + 9) & (blue >= red + 13)
    )
    near_black = (scene.value <= 28) & (green <= blue + 4) & (red <= blue + 6)
    return (dark_blue | near_black) & ~scene.cloud


def _false_color_post_water(pre: _Scene, post: _Scene, change: np.ndarray) -> np.ndarray:
    water = _false_color_water(post)
    red, green, blue = post.rgb.astype(np.int16).transpose(2, 0, 1)
    darkening = pre.lightness - post.lightness
    next_to_water = cv2.dilate(water.astype(np.uint8), _MASK_KERNEL).astype(bool)
    fringe = (
        (post.lightness <= 117) & (green <= 114) & (blue >= green - 2)
        & (blue >= red + 9) & (darkening >= 9)
        & (darkening + 30.0 * change >= 36)
        & (next_to_water | (change >= 0.60))
    )
    return (water | fringe) & ~post.cloud


def _dark_true_color_water(scene: _Scene) -> np.ndarray:
    red, green, blue = scene.rgb.astype(np.int16).transpose(2, 0, 1)
    cool_dark = (scene.lightness <= 64) & (blue >= green + 4) & (blue >= red - 2)
    neutral_dark = (scene.value <= 22) & (green <= blue + 2) & (red <= blue + 4)
    cloud_distance = cv2.distanceTransform(
        (~scene.cloud).astype(np.uint8), cv2.DIST_L2, cv2.DIST_MASK_3
    )
    shadow_range = max(3.0, 40.0 * max(scene.cloud.shape) / _ANALYSIS_EDGE)
    convincing_blue = (blue >= green + 8) & (scene.lab_b <= 123)
    outside_shadow = (cloud_distance > shadow_range) | convincing_blue
    return (cool_dark | neutral_dark) & outside_shadow & ~scene.cloud


def _muddy_water(scene: _Scene, obscured: np.ndarray, change: np.ndarray) -> np.ndarray:
    red_minus_green = scene.rgb[..., 0].astype(np.int16) - scene.rgb[..., 1]
    warm = (
        (scene.hue >= 7) & (scene.hue <= 38)
        & (red_minus_green >= 6)
        & (scene.saturation >= 35) & (scene.saturation <= 165)
        & (scene.value >= 70) & (scene.value <= 206)
        & (scene.lab_a >= 120) & (scene.lab_a <= 150)
        & (scene.lab_b >= 137) & (scene.lab_b <= 174)
        & ~obscured
    )
    coarse_texture = _local_std(scene.lightness, 9)
    smooth_core = (
        warm & (scene.texture <= 3.6)
        & (scene.chroma_texture <= 2.2) & (coarse_texture <= 5.4)
    )
    smooth_fringe = (
        warm & (scene.texture <= 5.5 + 1.2 * change)
        & (scene.chroma_texture <= 3.4) & (coarse_texture <= 9.5)
    )
    count, labels, stats, _ = cv2.connectedComponentsWithStats(
        smooth_fringe.astype(np.uint8), connectivity=8
    )
    area = stats[:, cv2.CC_STAT_AREA]
    core_area = np.bincount(labels[smooth_core], minlength=count)
    keep = (area >= _MIN_FLOOD_PIXELS) & (core_area >= 16) & (core_area >= 0.24 * area)
    keep[0] = False
    return keep[labels]


def _baseline_land_use(pre: _Scene, water: np.ndarray, mode: str) -> np.ndarray:
    red, green, blue = pre.rgb.astype(np.int16).transpose(2, 0, 1)
    greenness = (green >= red + 5) & (green >= blue + 10)
    olive_vegetation = (green >= red - 2) & (green >= blue + 17) & (pre.lab_a <= 122)
    green_cover = (greenness | olive_vegetation) & ~pre.cloud & ~water
    nearby_green = _box_mean(green_cover.astype(np.float32), 13)

    if mode == "false_color":
        dense = green_cover & (pre.lightness <= 116) & (nearby_green >= 0.76)
        roof_pink = (red >= green + 8) & (blue >= green - 12) & (pre.lab_a >= 133)
        roof_gray = (pre.saturation <= 57) & (pre.lab_b <= 140) & (pre.texture >= 6.0)
        urban = (roof_pink | roof_gray) & (pre.lightness >= 92) & ~green_cover
        crop = green_cover
    else:
        dense = green_cover & (pre.lightness <= 93) & (nearby_green >= 0.77)
        roof_tone = (pre.saturation <= 64) & (pre.lab_b <= 148)
        bright_detail = pre.lightness - _box_mean(pre.lightness, 9) >= 9.0
        urban = (
            roof_tone & bright_detail & (pre.lightness >= 124)
            & (pre.texture >= 8.0) & ~green_cover
        )
        dry_fields = (
            (pre.hue >= 13) & (pre.hue <= 43) & (pre.lab_b >= 137)
            & (pre.lightness >= 62) & (pre.lightness <= 193)
            & (pre.texture >= 6.5) & (nearby_green >= 0.10)
        )
        crop = green_cover | dry_fields

    land = np.full(pre.value.shape, _BARELAND, dtype=np.uint8)
    land[crop] = _CROPLAND
    land[dense] = _VEGETATION
    land[urban] = _URBAN
    land[water] = _WATER
    land[pre.cloud] = _CLOUD
    return land


def _clean_flood(raw: np.ndarray) -> np.ndarray:
    opened = cv2.morphologyEx(raw.astype(np.uint8), cv2.MORPH_OPEN, _MASK_KERNEL)
    closed = cv2.morphologyEx(opened, cv2.MORPH_CLOSE, _MASK_KERNEL)
    cleaned = (closed != 0) & raw
    _, labels, stats, _ = cv2.connectedComponentsWithStats(cleaned.astype(np.uint8), connectivity=8)
    keep = stats[:, cv2.CC_STAT_AREA] >= _MIN_FLOOD_PIXELS
    keep[0] = False
    return keep[labels]


def _rgba(color_hex: str, alpha: int) -> tuple[int, int, int, int]:
    color = int(color_hex[1:], 16)
    return color >> 16, (color >> 8) & 255, color & 255, alpha


def _land_overlay(classes: np.ndarray) -> np.ndarray:
    palette = np.zeros((256, 4), dtype=np.uint8)
    for class_id, (_, color) in enumerate(_LAND_CLASSES):
        palette[class_id] = _rgba(color, 165)
    return palette[classes]


def _mask_overlay(mask: np.ndarray, color: str) -> np.ndarray:
    overlay = np.zeros((*mask.shape, 4), dtype=np.uint8)
    overlay[mask] = _rgba(color, 225)
    return overlay


def _png_uri(overlay: np.ndarray) -> str:
    with BytesIO() as buffer:
        Image.fromarray(overlay).save(buffer, format="PNG", compress_level=3)
        return "data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode("ascii")


def _rescue_priority(counts: np.ndarray, clear_land_pixels: int) -> tuple[float, str]:
    weights = (0.0, 1.0, 0.8, 0.25, 0.18)
    exposure = float(counts @ weights) / max(clear_land_pixels, 1)
    score = round(100.0 * math.expm1(-5.0 * exposure) / math.expm1(-5.0), 2)
    if score >= 75:
        severity = "Critical"
    elif score >= 45:
        severity = "Severe"
    elif score >= 20:
        severity = "Moderate"
    else:
        severity = "Low"
    return score, severity


def analyze_flood_pair(
    pre_img: Image.Image,
    post_img: Image.Image,
    meters_per_pixel: float = 120.0,
    imagery_mode: str = "auto",
    *,
    _already_prepared: bool = False,
    selection=None,
) -> dict[str, object]:
    """Return new flooding, baseline land use, impact statistics, and PNG overlays.

    Both images must depict the same registered footprint. ``meters_per_pixel``
    is the scale of the returned analysis grid after resizing. Percentages use
    the full footprint, and inferred flood area uses pixels clear on both dates.
    The reported wall time includes model initialization on a cold call.
    """
    start = perf_counter()
    if imagery_mode not in _MODES:
        raise ValueError(f"imagery_mode must be one of {', '.join(_MODES)}")
    if not isinstance(pre_img, Image.Image) or not isinstance(post_img, Image.Image):
        raise TypeError("pre_img and post_img must be Pillow images")
    if min(*pre_img.size, *post_img.size) <= 0:
        raise ValueError("Both images must have nonzero width and height")
    scale_km = float(meters_per_pixel) / 1000.0
    pixel_area_km2 = scale_km * scale_km
    if (
        scale_km <= 0.0 or pixel_area_km2 <= 0.0
        or not math.isfinite(pixel_area_km2 * _ANALYSIS_EDGE**2)
    ):
        raise ValueError("meters_per_pixel must yield a positive, finite analysis area")

    if _already_prepared:
        pre_image, post_image = pre_img, post_img
    else:
        pre_image, post_image = _prepare_pair(pre_img, post_img)
    pre, post = _scene(pre_image), _scene(post_image)
    mode = _detect_mode(pre, post) if imagery_mode == "auto" else imagery_mode
    obscured = pre.cloud | post.cloud
    model, warnings = selection if selection is not None else cnn_engine.select()
    warnings = list(warnings)
    uncertainty = None
    if model is not None:
        before, after = model.predict(pre.rgb), model.predict(post.rgb)
        threshold = model.info["threshold"]
        pre_water, post_water = before > threshold, after > threshold
        flooded = post_water & ~pre_water & ~obscured
        # Highlight ambiguity on either date. No claim of calibrated uncertainty.
        ambiguity = 1 - np.minimum(np.abs(2 * before - 1), np.abs(2 * after - 1))
        rgba = np.zeros((*obscured.shape, 4), dtype=np.uint8)
        rgba[..., :3] = [255, 185, 50]
        rgba[..., 3] = np.where(obscured, 0, np.clip(ambiguity, 0, 1) * 225)
        uncertainty = _png_uri(rgba)
        if mode == "false_color":
            warnings.append("False-color channels differ from the training RGB bands.")
    else:
        no_change = np.zeros(pre.value.shape, dtype=np.float32)
        if obscured.all():
            distance = no_change
        else:
            try:
                distance = _semantic_change(pre, post)
            except Exception as exc:
                distance = no_change
                warnings.append(
                    "DINOv2 change map unavailable; using a zero change map. "
                    f"Set FLOODLENS_ALLOW_DOWNLOAD=1 to permit download. ({type(exc).__name__})"
                )
        change = np.clip((distance - 0.04) / 0.34, 0.0, 1.0)

        if mode == "false_color":
            pre_water = _false_color_water(pre)
            post_water = _false_color_post_water(pre, post, change)
        else:
            pre_water = _dark_true_color_water(pre) | _muddy_water(pre, pre.cloud, no_change)
            post_water = _dark_true_color_water(post) | _muddy_water(post, obscured, change)

        flooded = _clean_flood(post_water & ~pre_water & ~obscured)
    classes = _baseline_land_use(pre, pre_water, mode)
    critical = flooded & ((classes == _URBAN) | (classes == _CROPLAND))
    flood_counts = np.bincount(classes[flooded], minlength=len(_LAND_CLASSES))
    flooded_pixels = int(flood_counts.sum())
    total_pixels = int(classes.size)
    clear_land_pixels = int(np.count_nonzero(~obscured & ~pre_water))
    score, severity = _rescue_priority(flood_counts, clear_land_pixels)

    impact_breakdown = [
        {
            "class_name": label,
            "flooded_km2": int(flood_counts[class_id]) * pixel_area_km2,
            "percent_of_flood": 100.0 * int(flood_counts[class_id]) / max(flooded_pixels, 1),
            "color_hex": color,
        }
        for class_id, (label, color) in enumerate(_LAND_CLASSES)
    ]
    overlay_legend = (
        *_LAND_CLASSES, ("New Flood", _FLOOD_COLOR), ("Critical Impact", _CRITICAL_COLOR)
    )
    overlays = {
        "uncertainty_overlay": uncertainty,
        "land_use_overlay": _png_uri(_land_overlay(classes)),
        "flood_overlay": _png_uri(_mask_overlay(flooded, _FLOOD_COLOR)),
        "critical_impact_overlay": _png_uri(_mask_overlay(critical, _CRITICAL_COLOR)),
    }
    return {
        "engine_used": "cnn" if model else "rules",
        "engines": cnn_engine.metadata(model, warnings)["engines"],
        "warnings": warnings,
        "imagery_mode_used": mode,
        "stats": {
            "total_area_km2": total_pixels * pixel_area_km2,
            "total_flooded_km2": flooded_pixels * pixel_area_km2,
            "flooded_percentage": 100.0 * flooded_pixels / total_pixels,
            "cloud_obscured_percentage": 100.0 * int(np.count_nonzero(obscured)) / total_pixels,
            "rescue_priority_score": score,
            "severity_label": severity,
            "inference_time_sec": round(perf_counter() - start, 4),
            "impact_breakdown": impact_breakdown,
        },
        "legend": [{"label": label, "color_hex": color} for label, color in overlay_legend],
        "overlays": overlays,
    }


def _save_debug_blend(image: Image.Image, overlay_uri: str, filename: str) -> None:
    payload = base64.b64decode(overlay_uri.split(",", 1)[1])
    with Image.open(BytesIO(payload)) as overlay:
        active = overlay.getchannel("A").point([0] + [255] * 255)
        blended = Image.blend(image, overlay.convert("RGB"), 0.5)
        Image.composite(blended, image, active).save(filename, format="PNG")


if __name__ == "__main__":
    samples = Path(__file__).resolve().parent / "samples"
    _get_model()
    for prefix, resolution in (("kl", 120.0), ("st", 80.0)):
        with (
            Image.open(samples / f"{prefix}-before.jpg") as before,
            Image.open(samples / f"{prefix}-after.jpg") as after,
        ):
            result = analyze_flood_pair(before, after, meters_per_pixel=resolution)
            before_rgb, after_rgb = _prepare_pair(before, after)

        print(json.dumps({
            "pair": prefix,
            "imagery_mode_used": result["imagery_mode_used"],
            "stats": result["stats"],
        }, indent=2, allow_nan=False))
        _save_debug_blend(
            after_rgb, result["overlays"]["flood_overlay"], f"debug_{prefix}_flood.png"
        )
        _save_debug_blend(
            before_rgb, result["overlays"]["land_use_overlay"], f"debug_{prefix}_landuse.png"
        )
