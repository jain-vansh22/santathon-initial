"""FastAPI entry point for preset and uploaded satellite image analysis."""

from __future__ import annotations

import base64
import math
import json
import os
from collections.abc import AsyncIterator, Iterator
from contextlib import ExitStack, asynccontextmanager, contextmanager
from dataclasses import dataclass
from functools import cache
from io import BytesIO
from pathlib import Path
from threading import Lock
from typing import Annotated

from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from PIL import Image, ImageOps

if __package__:
    from . import model_engine
else:
    import model_engine


@dataclass(frozen=True, slots=True)
class _Preset:
    id: str
    name: str
    region: str
    pre_filename: str
    post_filename: str
    meters_per_pixel: float
    imagery_mode: str


_SAMPLES = Path(__file__).resolve().parent / "samples"
_PRESETS = {
    preset.id: preset
    for preset in (
        _Preset(
            "kerala",
            "Kerala Floods (Alappuzha / Kuttanad)",
            "False-Color Optical",
            "kl-before.jpg",
            "kl-after.jpg",
            120.0,
            "false_color",
        ),
        _Preset(
            "sutlej",
            "Punjab Floods (Sutlej / Harike Basin)",
            "True-Color Turbid Silt",
            "st-before.jpg",
            "st-after.jpg",
            80.0,
            "true_color_turbid",
        ),
    )
}
_ARTIFACTS = Path(__file__).resolve().parents[1] / "ml" / "artifacts"
_MAX_CACHE_ENTRIES = 24
_preset_cache: dict[tuple, bytes] = {}
_inference_lock = Lock()


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    yield


app = FastAPI(title="Satellite Flood Mapping API", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


@app.exception_handler(RequestValidationError)
async def _bad_request(_: Request, exc: RequestValidationError) -> JSONResponse:
    return JSONResponse(
        status_code=400,
        content={
            "detail": [
                {"loc": list(error["loc"]), "msg": error["msg"], "type": error["type"]}
                for error in exc.errors()
            ]
        },
    )


def _jpeg_uri(image: Image.Image, *, quality: int = 90) -> str:
    with BytesIO() as buffer:
        image.save(buffer, format="JPEG", quality=quality)
        encoded = base64.b64encode(buffer.getvalue()).decode("ascii")
    return f"data:image/jpeg;base64,{encoded}"


@cache
def _preset_catalog() -> list[dict[str, str | float]]:
    catalog = []
    for preset in _PRESETS.values():
        with Image.open(_SAMPLES / preset.post_filename) as source:
            source.thumbnail((192, 192), Image.Resampling.LANCZOS)
            thumbnail = ImageOps.exif_transpose(source).convert("RGB")
        catalog.append({
            "id": preset.id,
            "name": preset.name,
            "region": preset.region,
            "pre_filename": preset.pre_filename,
            "post_filename": preset.post_filename,
            "meters_per_pixel": preset.meters_per_pixel,
            "imagery_mode": preset.imagery_mode,
            "thumbnail": _jpeg_uri(thumbnail, quality=76),
        })
    return catalog


async def _lookup_preset(preset_id: str) -> _Preset:
    preset = _PRESETS.get(preset_id)
    if preset is None:
        raise HTTPException(status_code=404, detail="Unknown preset ID.")
    return preset


def _validate_options(meters_per_pixel: float, imagery_mode: str) -> None:
    scale_km = meters_per_pixel / 1000.0
    pixel_area = scale_km * scale_km
    max_area = pixel_area * model_engine._ANALYSIS_EDGE**2
    if scale_km <= 0.0 or pixel_area <= 0.0 or not math.isfinite(max_area):
        raise HTTPException(
            status_code=400, detail="meters_per_pixel must yield a positive, finite analysis area."
        )
    if imagery_mode not in model_engine._MODES:
        allowed = ", ".join(model_engine._MODES)
        raise HTTPException(status_code=400, detail=f"imagery_mode must be one of {allowed}.")


@contextmanager
def _open_upload(upload: UploadFile, field: str) -> Iterator[Image.Image]:
    with ExitStack() as stack:
        try:
            image = stack.enter_context(Image.open(upload.file))
            image.load()
        except (OSError, ValueError, SyntaxError, EOFError, Image.DecompressionBombError) as exc:
            raise HTTPException(status_code=400, detail=f"{field} must be a valid image.") from exc
        yield image


def _analysis_payload(
    before: Image.Image,
    after: Image.Image,
    *,
    preset_id: str | None,
    name: str,
    meters_per_pixel: float,
    imagery_mode: str,
    selection,
) -> dict[str, object]:
    prepared_before, prepared_after = model_engine._prepare_pair(before, after)
    result = model_engine.analyze_flood_pair(
        prepared_before, prepared_after, meters_per_pixel=meters_per_pixel,
        imagery_mode=imagery_mode, _already_prepared=True, selection=selection,
    )
    return {
        "preset_id": preset_id,
        "name": name,
        "meters_per_pixel": meters_per_pixel,
        "images": {
            "pre_image": _jpeg_uri(prepared_before),
            "post_image": _jpeg_uri(prepared_after),
        },
        **result,
    }


def resolve_engine(engine, allow_smoke):
    try:
        return model_engine.cnn_engine.select(engine, allow_smoke)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


def _preset_response_body(preset, meters_per_pixel, imagery_mode, engine, allow_smoke) -> bytes:
    with _inference_lock:
        selection = resolve_engine(engine, allow_smoke)
        model, warnings = selection
        key = (preset.id, meters_per_pixel, imagery_mode, model.info["checkpoint_id"] if model else None,
               model.flip if model else False, str(model.device) if model else "cpu", tuple(warnings))
        cached = _preset_cache.get(key)
        if cached is not None:
            return cached

        with (
            Image.open(_SAMPLES / preset.pre_filename) as before,
            Image.open(_SAMPLES / preset.post_filename) as after,
        ):
            result = _analysis_payload(
                before,
                after,
                preset_id=preset.id,
                name=preset.name,
                meters_per_pixel=meters_per_pixel,
                imagery_mode=imagery_mode, selection=selection,
            )

        # Cache the JSON bytes so hits skip serialization of the image data URIs.
        body = JSONResponse(content=result).body
        if len(_preset_cache) >= _MAX_CACHE_ENTRIES:
            del _preset_cache[next(iter(_preset_cache))]
        _preset_cache[key] = body
        return body


@app.get("/api/presets")
def list_presets() -> list[dict[str, str | float]]:
    return _preset_catalog()


@app.post("/api/analyze/preset/{preset_id}", response_class=JSONResponse)
async def analyze_preset(
    preset: Annotated[_Preset, Depends(_lookup_preset)],
    meters_per_pixel: float | None = None,
    imagery_mode: str | None = None,
    engine: str = "auto",
    allow_smoke: bool = False,
) -> Response:
    scale = preset.meters_per_pixel if meters_per_pixel is None else meters_per_pixel
    mode = preset.imagery_mode if imagery_mode is None else imagery_mode
    _validate_options(scale, mode)

    body = await run_in_threadpool(_preset_response_body, preset, scale, mode, engine, allow_smoke)
    return Response(content=body, media_type="application/json")


@app.post("/api/analyze/upload")
def analyze_upload(
    pre_image: Annotated[UploadFile, File()],
    post_image: Annotated[UploadFile, File()],
    meters_per_pixel: Annotated[float, Form()] = 100.0,
    imagery_mode: Annotated[str, Form()] = "auto",
    engine: Annotated[str, Form()] = "auto",
    allow_smoke: Annotated[bool, Form()] = False,
) -> dict[str, object]:
    max_bytes = int(os.getenv("FLOODLENS_MAX_UPLOAD_BYTES", str(25 * 1024 * 1024)))
    for upload in (pre_image, post_image):
        upload.file.seek(0, 2)
        size = upload.file.tell()
        upload.file.seek(0)
        if size > max_bytes:
            raise HTTPException(status_code=413, detail=f"Each image must be at most {max_bytes} bytes.")
    _validate_options(meters_per_pixel, imagery_mode)
    with _open_upload(pre_image, "pre_image") as before:
        with _open_upload(post_image, "post_image") as after:
            with _inference_lock:
                return _analysis_payload(
                    before,
                    after,
                    preset_id=None,
                    name="Uploaded Image Pair",
                    meters_per_pixel=meters_per_pixel,
                    imagery_mode=imagery_mode, selection=resolve_engine(engine, allow_smoke),
                )


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/engines")
def engines() -> dict[str, object]:
    return model_engine.cnn_engine.metadata(*model_engine.cnn_engine.select())


@app.get("/api/metrics")
def metrics() -> list[dict[str, object]]:
    root = _ARTIFACTS
    records = []
    if root.exists():
        for path in sorted(root.glob("*/metrics.json")):
            try:
                records.append(json.loads(path.read_text()))
            except (OSError, json.JSONDecodeError):
                continue
    return records
