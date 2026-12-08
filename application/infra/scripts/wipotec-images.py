#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow>=13"]
# ///
"""Imports the official WIPOTEC product renders into the website's product galleries.

Source: the WIPOTEC partner cloud (public Nextcloud share), "Digital_WithoutBackground" PNGs.
Each product gets three pictures in the same order: left (WIPOTEC _01, front-left three-quarter),
front (_02) and right (_03, front-right three-quarter). Every render is cropped to the machine and
its shadow, given the same transparent margin, and saved as WebP with alpha.

Usage:
    uv run application/infra/scripts/wipotec-images.py [--sheet PATH] [PRODUCT ...]

Output: application/frontend/src/assets/equipment/<product>/<product>-{left,front,right}.webp, and
the gallery list of application/frontend/src/content/equipment/<category>/<product>.ua.md (the
English pages fall back to it).
"""

import io
import re

from PIL import Image

ANGLES = ("left", "front", "right")

# product slug -> (content category, cloud path under "Business Units/" with {n}, numbers in
# left, front, right order). Each product keeps the variant the site showed before.
PRODUCTS: dict[str, tuple[str, str, tuple[str, str, str]]] = {
    "ec-e": (
        "checkweigher",
        "CW/EC-E/Pictures/Digital/EC-E_{n}_Digital_WithoutBackground.png",
        ("01", "02", "03"),
    ),
    "hc-a": (
        "checkweigher",
        (
            "CW/HC-A/Pictures/HC-A Basis Food/Digital/"
            "HC-A_{n}_SRB_79002805_Digital_WithoutBackground.png"
        ),
        ("01", "02", "03"),
    ),
    "hc-a-md": (
        "checkweigher",
        "CW/HC-A-MD/Pictures/Digital/HC-A with MD_{n}_SRA_04560233_Digital_WithoutBackground.png",
        ("01", "02", "03"),
    ),
    "hc-m": (
        "checkweigher",
        "CW/HC-M/Pictures/Digital/HC-M_{n}_Digital_WithoutBackground.png",
        ("01", "02", "03"),
    ),
    "hc-m-mdi": (
        "checkweigher",
        "CW/HC-M-MDi/Pictures/Digital/HC-M-MDi_{n}_SRA_79001774_Digital_WithoutBackground.png",
        ("01", "02", "03"),
    ),
    "hc-m-sl": (
        "checkweigher",
        "CW/HC-M-SL/Pictures/Digital/HC-ML-SL_{n}_Digital_WithoutBackground.png",
        ("00", "01", "02"),
    ),
    "hc-ml": (
        "catchweigher",
        "M&L/HC-ML/Pictures/HC-ML_{n}_72102478_Digital_WithoutBackground.png",
        ("01", "02", "03"),
    ),
    "hc-sl": (
        "catchweigher",
        "M&L/HC-SL/Pictures/HC-SL_{n}_Digital_WithoutBackground.png",
        ("01", "02", "03"),
    ),
    "hc-warehouse": (
        "catchweigher",
        "M&L/HC-Warehouse/Pictures/HC-Warehouse_72105245_{n}_SRB_Digital_WithoutBackground.png",
        ("01", "02", "03"),
    ),
    "tqs-cp": (
        "track-and-trace",
        "TT/TQS-CP/Pictures/Digital/TQS-CP_MP-EXT6_{n}_SRA_77010040_Digital_WithoutBackground.png",
        ("01", "02", "03"),
    ),
    "tqs-hc-a": (
        "track-and-trace",
        (
            "TT/TQS-HC-A/Pictures/TQS-HC-A_04515100/Digital/"
            "TQS-HC-A_{n}_SRA_4515100_Digital_WithoutBackground.png"
        ),
        ("01", "02", "03"),
    ),
    "tqs-hc-a-te": (
        "track-and-trace",
        (
            "TT/TQS-HC-A/Pictures/TQS-HC-A-TAMPER-EVIDENT_70015055/Digital/"
            "TQS-HC-A_TE_EU_{n}_SRA_70015055_Digital_WithoutBackground.png"
        ),
        ("01", "02", "03"),
    ),
    "tqs-sp": (
        "track-and-trace",
        "TT/TQS-SP/Pictures/Digital/TQS-SP_EU_FT_{n}_SRA_70015060_Digital_WithoutBackground.png",
        ("01", "02", "03"),
    ),
}


def crop_to_content(
    img: Image.Image, margin_ratio: float = 0.04, alpha_threshold: int = 2
) -> Image.Image:
    """Crops to the pixels with alpha above the threshold (shadow included) plus an even margin."""
    img = img.convert("RGBA")
    mask = img.getchannel("A").point(lambda v: 255 if v > alpha_threshold else 0)
    box = mask.getbbox()
    if box is None:
        raise ValueError("image has no visible pixels")
    content = img.crop(box)
    margin = round(max(content.size) * margin_ratio)
    out = Image.new("RGBA", (content.width + 2 * margin, content.height + 2 * margin), (0, 0, 0, 0))
    out.paste(content, (margin, margin))
    return out


def encode_webp(img: Image.Image, max_side: int = 1600, max_bytes: int = 300 * 1024) -> bytes:
    """Encodes as WebP with alpha, within max_side and max_bytes, never enlarging."""
    img = img.convert("RGBA")
    img.thumbnail((max_side, max_side), Image.LANCZOS)
    while True:
        for quality in (90, 80, 70, 60):
            buf = io.BytesIO()
            img.save(buf, "WEBP", quality=quality, method=4)
            if buf.tell() <= max_bytes:
                return buf.getvalue()
        # Still too big at the lowest quality: shrink by the area ratio, at least 10%
        scale = min(0.9, (max_bytes / buf.tell()) ** 0.5)
        img = img.resize(
            (max(1, round(img.width * scale)), max(1, round(img.height * scale))), Image.LANCZOS
        )


def gallery_paths(slug: str) -> list[str]:
    """Content paths of a product's pictures, in gallery order."""
    return [f"/assets/equipment/{slug}/{slug}-{angle}.webp" for angle in ANGLES]


_GALLERY = re.compile(r"^gallery:\n(?:  - .*\n)*", re.MULTILINE)


def rewrite_gallery(markdown: str, paths: list[str]) -> str:
    """Replaces the frontmatter gallery list with paths, leaving everything else as it was."""
    if not _GALLERY.search(markdown):
        raise ValueError("no gallery list in frontmatter")
    block = "gallery:\n" + "".join(f"  - {p}\n" for p in paths)
    return _GALLERY.sub(lambda _: block, markdown, count=1)
