"""Reusable Pillow image upload validation, EXIF stripping, and WebP conversion."""

from __future__ import annotations

import io
from dataclasses import dataclass
from typing import BinaryIO

from django.conf import settings
from django.core.files.base import ContentFile
from PIL import Image, ImageOps, UnidentifiedImageError

from apps.core.constants import ALLOWED_IMAGE_FORMATS, DEFAULT_MAX_IMAGE_DIMENSION
from apps.core.policies import DomainError


class InvalidImageUploadError(DomainError):
    status_code = 400
    error_code = "invalid_image"


@dataclass(frozen=True)
class ProcessedImage:
    content: ContentFile[bytes]
    byte_size: int
    width: int
    height: int


def validate_and_optimize_image(
    file_obj: BinaryIO,
    *,
    filename: str = "upload.webp",
    max_bytes: int | None = None,
    max_dimension: int = DEFAULT_MAX_IMAGE_DIMENSION,
    quality: int = 85,
) -> ProcessedImage:
    """Validate magic bytes, enforce size cap, strip EXIF, and re-encode to WebP."""
    limit = max_bytes if max_bytes is not None else int(
        getattr(settings, "MAX_IMAGE_UPLOAD_BYTES", 5 * 1024 * 1024)
    )

    raw_bytes = file_obj.read(limit + 1)
    if not raw_bytes:
        raise InvalidImageUploadError("Uploaded image file is empty.")
    if len(raw_bytes) > limit:
        raise InvalidImageUploadError(f"Image exceeds maximum allowed size of {limit} bytes.")

    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            if img.format not in ALLOWED_IMAGE_FORMATS:
                raise InvalidImageUploadError(
                    f"Unsupported image format: {img.format or 'unknown'}."
                )
            img.verify()

        with Image.open(io.BytesIO(raw_bytes)) as img:
            # Apply EXIF orientation before stripping EXIF metadata via re-encode
            img = ImageOps.exif_transpose(img)
            img.thumbnail((max_dimension, max_dimension), Image.Resampling.LANCZOS)
            if img.mode not in ("RGB", "RGBA"):
                img = img.convert("RGBA" if "transparency" in img.info else "RGB")

            out = io.BytesIO()
            img.save(out, format="WEBP", quality=quality, method=4)
            optimized_bytes = out.getvalue()
            width, height = img.size
    except InvalidImageUploadError:
        raise
    except (UnidentifiedImageError, OSError) as exc:
        raise InvalidImageUploadError("File is not a valid image.") from exc

    stem = filename.rsplit(".", 1)[0] or "upload"
    content_file: ContentFile[bytes] = ContentFile(optimized_bytes, name=f"{stem}.webp")
    return ProcessedImage(
        content=content_file,
        byte_size=len(optimized_bytes),
        width=width,
        height=height,
    )
