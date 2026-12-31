from PIL import Image, UnidentifiedImageError
from rest_framework.exceptions import ValidationError


MAX_IMAGE_BYTES = 5 * 1024 * 1024
MAX_IMAGE_PIXELS = 40_000_000
MAX_IMAGE_FRAMES = 120
CONTENT_TYPES = {"PNG": "image/png", "JPEG": "image/jpeg", "GIF": "image/gif", "WEBP": "image/webp"}


def validate_image_upload(upload):
    if upload.size > MAX_IMAGE_BYTES:
        raise ValidationError({"file": ["이미지는 5MB까지 업로드할 수 있습니다."]})
    try:
        upload.seek(0)
        with Image.open(upload) as image:
            image_format = (image.format or "").upper()
            width, height = image.size
            frames = getattr(image, "n_frames", 1)
            image.verify()
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as exc:
        raise ValidationError({"file": ["유효한 이미지 파일이 아닙니다."]}) from exc
    finally:
        upload.seek(0)
    if image_format not in CONTENT_TYPES:
        raise ValidationError({"file": ["PNG, JPEG, GIF, WebP 이미지만 사용할 수 있습니다."]})
    if width * height > MAX_IMAGE_PIXELS or frames > MAX_IMAGE_FRAMES:
        raise ValidationError({"file": ["이미지 해상도 또는 프레임 수가 너무 큽니다."]})
    return CONTENT_TYPES[image_format]
