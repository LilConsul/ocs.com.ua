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

import argparse
import base64
import io
import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path

from PIL import Image, ImageChops

ROOT = Path(__file__).resolve().parents[3]
# Public share link https://cloud.wipotec.com/index.php/s/<token>; WebDAV takes the token as user.
SHARE_TOKEN = "6VVNhjzlO6Wh3DQ"
WEBDAV_ROOT = "https://cloud.wipotec.com/public.php/webdav/Business%20Units/"
# Angles whose cloud file is unusable, taken from a local copy of the same WIPOTEC render.
# hc-warehouse _01 is opaque on white despite its WithoutBackground name; the override is
# WIPOTEC's transparent cut of the same render from wipotec.com.
OVERRIDES: dict[tuple[str, str], Path] = {
    ("hc-warehouse", "left"): Path(__file__).parent
    / "wipotec-overrides"
    / "hc-warehouse-left.webp",
}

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


def remove_haze(img: Image.Image, low: int = 24, high: int = 64) -> Image.Image:
    """Drops the renders' faint floor haze and keeps the contact shadow.

    Alpha up to `low` becomes 0, alpha from `high` up is unchanged, and the range between is
    stretched linearly so the shadow still fades out smoothly.
    """
    img = img.convert("RGBA")
    lut = [
        0 if a <= low else a if a >= high else round((a - low) * high / (high - low))
        for a in range(256)
    ]
    img.putalpha(img.getchannel("A").point(lut))
    return img


def crop_to_content(
    img: Image.Image, margin_ratio: float = 0.14, alpha_threshold: int = 24
) -> Image.Image:
    """Crops to the visible machine and shadow (alpha above the threshold) plus an even margin.

    The margin keeps whatever the render has there (the faint end of the floor shadow) and fades it
    to fully transparent at the outer edge, so the crop never shows a hard line.
    """
    img = img.convert("RGBA")
    box = img.getchannel("A").point(lambda v: 255 if v > alpha_threshold else 0).getbbox()
    if box is None:
        raise ValueError("image has no visible pixels")
    left, top, right, bottom = box
    margin = round(max(right - left, bottom - top) * margin_ratio)
    # crop() pads with transparent pixels where the box goes past the image
    out = img.crop((left - margin, top - margin, right + margin, bottom + margin))
    if margin:
        w, h = out.size

        def ramp(n: int) -> list[int]:
            return [min(255, round(255 * min(i, n - 1 - i) / margin)) for i in range(n)]

        horizontal = Image.new("L", (w, 1))
        horizontal.putdata(ramp(w))
        vertical = Image.new("L", (1, h))
        vertical.putdata(ramp(h))
        fade = ImageChops.darker(horizontal.resize((w, h)), vertical.resize((w, h)))
        out.putalpha(ImageChops.multiply(out.getchannel("A"), fade))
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


# List items may be indented (the CMS writes two spaces) or start at column 0
_GALLERY = re.compile(r"^gallery:[ \t]*\n(?:[ \t]*- .*\n)*", re.MULTILINE)


def rewrite_gallery(markdown: str, paths: list[str]) -> str:
    """Replaces the frontmatter gallery list with paths, leaving everything else as it was."""
    if not _GALLERY.search(markdown):
        raise ValueError("no gallery list in frontmatter")
    block = "gallery:\n" + "".join(f"  - {p}\n" for p in paths)
    return _GALLERY.sub(lambda _: block, markdown, count=1)


def fetch(cloud_path: str) -> bytes:
    """Downloads a file from the share, path relative to "Business Units/"."""
    req = urllib.request.Request(WEBDAV_ROOT + urllib.parse.quote(cloud_path))
    token = base64.b64encode(f"{SHARE_TOKEN}:".encode()).decode()
    req.add_header("Authorization", f"Basic {token}")
    with urllib.request.urlopen(req, timeout=120) as resp:
        return resp.read()


def save_sheet(rows: list[tuple[str, list[Image.Image]]], path: Path, cell: int = 320) -> None:
    """Writes a contact sheet, one row per product (left, front, right), on white."""
    sheet = Image.new("RGB", (cell * len(ANGLES), cell * len(rows)), "white")
    for r, (_, images) in enumerate(rows):
        for c, img in enumerate(images):
            thumb = img.copy()
            thumb.thumbnail((cell - 10, cell - 10))
            x = c * cell + (cell - thumb.width) // 2
            y = r * cell + (cell - thumb.height) // 2
            sheet.paste(thumb, (x, y), thumb)
    sheet.save(path)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("products", nargs="*", help="product slugs (default: all)")
    parser.add_argument("--sheet", type=Path, help="also write a contact sheet PNG here")
    args = parser.parse_args(argv)
    unknown = [p for p in args.products if p not in PRODUCTS]
    if unknown:
        print(f"unknown products: {', '.join(unknown)}", file=sys.stderr)
        return 2
    frontend = ROOT / "application" / "frontend" / "src"
    rows = []
    for slug in args.products or PRODUCTS:
        category, pattern, numbers = PRODUCTS[slug]
        out_dir = frontend / "assets" / "equipment" / slug
        md = frontend / "content" / "equipment" / category / f"{slug}.ua.md"
        # Build all three angles and the new Markdown first, so a failure leaves the product as it was
        encoded = {}
        for angle, n in zip(ANGLES, numbers, strict=True):
            override = OVERRIDES.get((slug, angle))
            if override:
                src = Image.open(override)
            else:
                src = Image.open(io.BytesIO(fetch(pattern.format(n=n)))).convert("RGBA")
                if src.getchannel("A").getextrema()[0] == 255:
                    raise ValueError(f"{slug} {angle}: render has a background, add an override")
            # The crop threshold applies after remove_haze: alpha 24 there is about 39 in the render
            encoded[angle] = encode_webp(crop_to_content(remove_haze(src)))
        markdown = rewrite_gallery(md.read_text(encoding="utf-8"), gallery_paths(slug))

        out_dir.mkdir(parents=True, exist_ok=True)
        images = []
        for angle, data in encoded.items():
            (out_dir / f"{slug}-{angle}.webp").write_bytes(data)
            images.append(Image.open(io.BytesIO(data)).convert("RGBA"))
            w, h = images[-1].size
            print(f"{slug}-{angle}.webp  {w}x{h}  {len(data) // 1024} KB")
        md.write_text(markdown, encoding="utf-8", newline="\n")
        rows.append((slug, images))
    if args.sheet:
        save_sheet(rows, args.sheet)
    return 0


if __name__ == "__main__":
    sys.exit(main())
