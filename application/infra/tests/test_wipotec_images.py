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
remove_haze = _mod.remove_haze


def render(faint_spread=False):
    img = Image.new("RGBA", (1000, 1000), (0, 0, 0, 0))
    if faint_spread:
        img.paste((0, 0, 0, 4), (100, 720, 900, 730))  # near-invisible floor haze
    img.paste((0, 0, 0, 30), (350, 700, 650, 740))  # visible shadow 300x40
    img.paste((50, 50, 50, 255), (400, 300, 600, 700))  # machine 200x400
    return img


def test_crop_keeps_visible_shadow_and_adds_margin():
    out = crop_to_content(render(), margin_ratio=0.04)
    # box (350, 300, 650, 740) = 300x440, margin round(440 * 0.04) = 18 on each side
    assert out.size == (336, 476)
    assert out.getpixel((0, 0))[3] == 0
    assert out.getpixel((18 + 150, 18 + 200))[3] == 255  # machine
    assert out.getpixel((18 + 10, 18 + 430))[3] == 30  # shadow kept


def test_crop_ignores_near_invisible_spread():
    assert crop_to_content(render(faint_spread=True), margin_ratio=0.04).size == (336, 476)


def test_crop_fades_out_at_the_edges():
    out = crop_to_content(render(faint_spread=True), margin_ratio=0.04)
    row = 18 + 425  # inside the faint haze, outside the visible shadow box on the sides
    assert out.getpixel((0, row))[3] == 0
    assert out.getpixel((9, row))[3] == 2  # haze faded to half, halfway through the margin
    assert out.getpixel((18 + 10, row))[3] == 30  # visible shadow untouched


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


def test_main_writes_pictures_and_gallery(tmp_path, monkeypatch):
    md = tmp_path / "application/frontend/src/content/equipment/checkweigher/hc-a.ua.md"
    md.parent.mkdir(parents=True)
    md.write_text("---\ngallery:\n  - /old.webp\ntitle: HC-A\n---\n", encoding="utf-8")
    fetched = []

    def fake_fetch(path):
        fetched.append(path)
        img = Image.new("RGBA", (300, 300), (0, 0, 0, 0))
        img.paste((90, 90, 90, 255), (100, 50, 200, 250))
        buf = io.BytesIO()
        img.save(buf, "PNG")
        return buf.getvalue()

    monkeypatch.setattr(_mod, "ROOT", tmp_path)
    monkeypatch.setattr(_mod, "fetch", fake_fetch)
    assert _mod.main(["hc-a"]) == 0
    assert [p.split("/")[-1][:7] for p in fetched] == ["HC-A_01", "HC-A_02", "HC-A_03"]
    out = tmp_path / "application/frontend/src/assets/equipment/hc-a"
    assert sorted(p.name for p in out.iterdir()) == [
        "hc-a-front.webp",
        "hc-a-left.webp",
        "hc-a-right.webp",
    ]
    assert Image.open(out / "hc-a-left.webp").size == (
        156,
        256,
    )  # 100x200 + 14% of 200 = 28 each side
    assert md.read_text(encoding="utf-8") == (
        "---\ngallery:\n  - /assets/equipment/hc-a/hc-a-left.webp\n"
        "  - /assets/equipment/hc-a/hc-a-front.webp\n"
        "  - /assets/equipment/hc-a/hc-a-right.webp\ntitle: HC-A\n---\n"
    )


def png_bytes(img):
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return buf.getvalue()


def setup_product(tmp_path, monkeypatch, fetch):
    md = tmp_path / "application/frontend/src/content/equipment/catchweigher/hc-warehouse.ua.md"
    md.parent.mkdir(parents=True)
    md.write_text("---\ngallery:\n  - /old.webp\n---\n", encoding="utf-8")
    monkeypatch.setattr(_mod, "ROOT", tmp_path)
    monkeypatch.setattr(_mod, "fetch", fetch)


def test_main_uses_local_override_instead_of_cloud(tmp_path, monkeypatch):
    fetched = []
    setup_product(tmp_path, monkeypatch, lambda p: fetched.append(p) or png_bytes(render()))
    override = tmp_path / "left.webp"
    render().save(override, "WEBP")
    monkeypatch.setattr(_mod, "OVERRIDES", {("hc-warehouse", "left"): override})
    assert _mod.main(["hc-warehouse"]) == 0
    assert len(fetched) == 2 and "_01_" not in "".join(fetched)


def test_main_rejects_opaque_render(tmp_path, monkeypatch):
    opaque = Image.new("RGBA", (50, 50), (255, 255, 255, 255))
    setup_product(tmp_path, monkeypatch, lambda p: png_bytes(opaque))
    monkeypatch.setattr(_mod, "OVERRIDES", {})
    with pytest.raises(ValueError, match="background"):
        _mod.main(["hc-warehouse"])


def test_main_writes_markdown_with_lf_line_endings(tmp_path, monkeypatch):
    setup_product(tmp_path, monkeypatch, lambda p: png_bytes(render()))
    monkeypatch.setattr(_mod, "OVERRIDES", {})
    assert _mod.main(["hc-warehouse"]) == 0
    md = tmp_path / "application/frontend/src/content/equipment/catchweigher/hc-warehouse.ua.md"
    assert b"\r\n" not in md.read_bytes()


def test_crop_default_margin_matches_old_site_pictures():
    # 300x440 box, round(440 * 0.14) = 62 on each side
    assert crop_to_content(render()).size == (424, 564)


def test_remove_haze_drops_faint_alpha_and_keeps_solid():
    img = Image.new("RGBA", (5, 1))
    img.putdata([(0, 0, 0, a) for a in (20, 24, 44, 64, 255)])
    out = remove_haze(img)
    alphas = [out.getpixel((x, 0))[3] for x in range(5)]
    assert alphas == [0, 0, 32, 64, 255]


def test_rewrite_gallery_replaces_unindented_items():
    md = "---\ngallery:\n- /a.webp\n- /b.webp\ndatasheet: /d.pdf\n---\n"
    assert (
        rewrite_gallery(md, ["/x.webp"]) == "---\ngallery:\n  - /x.webp\ndatasheet: /d.pdf\n---\n"
    )


def test_main_leaves_product_untouched_when_an_angle_fails(tmp_path, monkeypatch):
    def fetch(path):
        if "_02_" in path:
            return png_bytes(Image.new("RGBA", (50, 50), (255, 255, 255, 255)))
        return png_bytes(render())

    setup_product(tmp_path, monkeypatch, fetch)
    monkeypatch.setattr(_mod, "OVERRIDES", {})
    md = tmp_path / "application/frontend/src/content/equipment/catchweigher/hc-warehouse.ua.md"
    before = md.read_text(encoding="utf-8")
    with pytest.raises(ValueError):
        _mod.main(["hc-warehouse"])
    out = tmp_path / "application/frontend/src/assets/equipment/hc-warehouse"
    assert not out.exists() or not any(out.iterdir())
    assert md.read_text(encoding="utf-8") == before
