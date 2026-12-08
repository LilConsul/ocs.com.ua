"""Tests for wipotec-images.py.

Covers the pure helpers: cropping renders to the machine and its shadow, WebP encoding within the
site's size limits, and rewriting the gallery list in product Markdown.
"""

import importlib.util
import io
import os
import pathlib

import pytest
from PIL import Image

_script = pathlib.Path(__file__).parents[1] / "scripts" / "wipotec-images.py"
_spec = importlib.util.spec_from_file_location("wipotec_images", _script)
_mod = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_mod)
PRODUCTS = _mod.PRODUCTS
crop_to_content = _mod.crop_to_content
encode_webp = _mod.encode_webp
gallery_paths = _mod.gallery_paths
rewrite_gallery = _mod.rewrite_gallery


def test_crop_keeps_faint_shadow_and_adds_margin():
    img = Image.new("RGBA", (1000, 1000), (0, 0, 0, 0))
    img.paste((50, 50, 50, 255), (400, 300, 600, 700))  # machine 200x400
    img.paste((0, 0, 0, 4), (300, 700, 700, 760))  # faint shadow 400x60
    out = crop_to_content(img)
    # box 400x460, margin round(460 * 0.04) = 18 on each side
    assert out.size == (436, 496)
    assert out.getpixel((0, 0))[3] == 0
    assert out.getpixel((18, 18 + 400))[3] == 4  # shadow corner kept


def test_crop_rejects_fully_transparent():
    with pytest.raises(ValueError):
        crop_to_content(Image.new("RGBA", (10, 10), (0, 0, 0, 0)))


def test_encode_webp_does_not_upscale():
    small = Image.new("RGBA", (500, 700), (10, 20, 30, 255))
    assert Image.open(io.BytesIO(encode_webp(small))).size == (500, 700)


def test_encode_webp_shrinks_to_max_side_and_keeps_alpha():
    big = Image.new("RGBA", (2400, 2000), (10, 20, 30, 128))
    im = Image.open(io.BytesIO(encode_webp(big)))
    assert im.format == "WEBP"
    assert im.size == (1600, 1333)
    assert im.mode == "RGBA"


def test_encode_webp_stays_under_max_bytes():
    noisy = Image.frombytes("RGBA", (800, 800), os.urandom(800 * 800 * 4))
    data = encode_webp(noisy, max_bytes=100 * 1024)
    assert len(data) <= 100 * 1024
    assert Image.open(io.BytesIO(data)).format == "WEBP"


def test_gallery_paths_order():
    assert gallery_paths("hc-a") == [
        "/assets/equipment/hc-a/hc-a-left.webp",
        "/assets/equipment/hc-a/hc-a-front.webp",
        "/assets/equipment/hc-a/hc-a-right.webp",
    ]


def test_rewrite_gallery_keeps_other_fields():
    md = "---\norder: 1\ngallery:\n  - /a.webp\n  - /b.webp\ndatasheet: /d.pdf\n---\nBody\n"
    out = rewrite_gallery(md, ["/x.webp", "/y.webp", "/z.webp"])
    assert out == (
        "---\norder: 1\ngallery:\n  - /x.webp\n  - /y.webp\n  - /z.webp\n"
        "datasheet: /d.pdf\n---\nBody\n"
    )


def test_rewrite_gallery_requires_existing_list():
    with pytest.raises(ValueError):
        rewrite_gallery("---\norder: 1\n---\n", ["/x.webp"])


def test_products_cover_the_thirteen_wipotec_products():
    assert set(PRODUCTS) == {
        "ec-e",
        "hc-a",
        "hc-a-md",
        "hc-m",
        "hc-m-mdi",
        "hc-m-sl",
        "hc-ml",
        "hc-sl",
        "hc-warehouse",
        "tqs-cp",
        "tqs-hc-a",
        "tqs-hc-a-te",
        "tqs-sp",
    }
    for category, pattern, numbers in PRODUCTS.values():
        assert "{n}" in pattern and "WithoutBackground" in pattern.replace(" ", "")
        assert len(numbers) == 3
