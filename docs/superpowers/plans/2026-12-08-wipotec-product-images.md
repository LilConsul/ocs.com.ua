# WIPOTEC Product Images Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the 13 WIPOTEC product galleries with the official "without background" renders, cropped, WebP, named `<product>-left/front/right.webp`, in left, front, right order.

**Architecture:** One re-runnable Python script downloads the 39 PNGs from the public Nextcloud share over WebDAV, crops each to its visible pixels (shadow included) plus a fixed margin, writes WebP with alpha, and rewrites the `gallery:` lists in the `.ua.md` files. Pure helpers are unit-tested; the network part is run once and checked by eye.

**Tech Stack:** Python 3.11+ with Pillow 13 (`uv run --script`), pytest in `application/infra`, Astro content Markdown.

**Spec:** `docs/superpowers/specs/2026-12-08-wipotec-product-images-design.md`

## Global Constraints

- Source: `Digital_WithoutBackground` PNGs only, never the `Print` or `Digital.jpg` files.
- Order in every gallery: `left` (WIPOTEC `_01`), `front` (`_02`), `right` (`_03`).
- Output path: `application/frontend/src/assets/equipment/<product>/<product>-{left,front,right}.webp`; content references: `/assets/equipment/<product>/<product>-<angle>.webp`.
- Each image at most 1600 px on a side and 300 KB; never upscaled.
- Same margin on every image: 4% of the cropped box's longer side, transparent.
- Mesutronic metal detectors and `miscellaneous/spare-parts` are not touched.
- Commit messages: `type(scope): subject`, lowercase, no period, at most 72 characters, no co-author lines, no emojis.

## Review Focus

- Faint shadow pixels (alpha 1 to 10) get cut off by the crop, so the shadow looks sliced: crop threshold is alpha > 2, tested in Task 1.
- A large render (HC-ML 72102478 is 1200, others up to 1600) after crop + margin exceeds 1600 px or 300 KB: encoder downsizes/lowers quality, tested in Task 1.
- Rewriting `gallery:` damages neighbouring frontmatter (e.g. `datasheet:` right after it): tested in Task 1.
- A WIPOTEC file is mislabelled (`_01` not the left view, HC-M-SL numbered `00..02`): contact sheet review in Task 2.
- An old `csm_*`/`image_*` file still referenced somewhere after deletion: grep + build in Task 3.

Builder call (deviation from spec): the script lives in `application/infra/scripts/wipotec-images.py`, next to `check-images.py`, so its tests run in the existing infra pytest suite that already has Pillow.

______________________________________________________________________

### Task 1: Image and content helpers

**Files:**

- Create: `application/infra/scripts/wipotec-images.py`
- Test: `application/infra/tests/test_wipotec_images.py` (load the script with `importlib.util.spec_from_file_location`, like `test_check_images.py`)

**Interfaces:**

- Produces:

  - `ANGLES: tuple[str, ...] = ("left", "front", "right")`
  - `PRODUCTS: dict[str, tuple[str, str, tuple[str, str, str]]]` keyed by product slug (e.g. `"hc-a"`) -> `(content_category, cloud_pattern, numbers)`, where `cloud_pattern` contains `{n}` and `numbers` is the three WIPOTEC numbers in left, front, right order (`("01", "02", "03")`, HC-M-SL decided in Task 2). The 13 entries come from the spec's mapping table.
  - `crop_to_content(img: Image.Image, margin_ratio: float = 0.04, alpha_threshold: int = 2) -> Image.Image` (RGBA in, RGBA out)
  - `encode_webp(img: Image.Image, max_side: int = 1600, max_bytes: int = 300 * 1024) -> bytes`
  - `gallery_paths(slug: str) -> list[str]`
  - `rewrite_gallery(markdown: str, paths: list[str]) -> str`

- [ ] **Step 1: Write the failing tests**

```python
def test_crop_keeps_faint_shadow_and_adds_margin():
    img = Image.new("RGBA", (1000, 1000), (0, 0, 0, 0))
    img.paste((50, 50, 50, 255), (400, 300, 600, 700))   # machine 200x400
    img.paste((0, 0, 0, 4), (300, 700, 700, 760))        # faint shadow 400x60
    out = crop_to_content(img)
    # box 400x460, margin 4% of 460 = 18 (round) on each side
    assert out.size == (436, 496)
    assert out.getpixel((0, 0))[3] == 0

def test_crop_rejects_fully_transparent():
    with pytest.raises(ValueError):
        crop_to_content(Image.new("RGBA", (10, 10), (0, 0, 0, 0)))

def test_encode_webp_limits_and_no_upscale():
    small = Image.new("RGBA", (500, 700), (10, 20, 30, 255))
    assert Image.open(io.BytesIO(encode_webp(small))).size == (500, 700)
    big = Image.frombytes("RGBA", (2400, 2000), os.urandom(2400 * 2000 * 4))
    data = encode_webp(big)
    im = Image.open(io.BytesIO(data))
    assert im.format == "WEBP" and max(im.size) <= 1600 and len(data) <= 300 * 1024
    assert im.mode == "RGBA"

def test_gallery_paths_order():
    assert gallery_paths("hc-a") == [
        "/assets/equipment/hc-a/hc-a-left.webp",
        "/assets/equipment/hc-a/hc-a-front.webp",
        "/assets/equipment/hc-a/hc-a-right.webp",
    ]

def test_rewrite_gallery_keeps_other_fields():
    md = "---\norder: 1\ngallery:\n  - /a.webp\n  - /b.webp\ndatasheet: /d.pdf\n---\nBody\n"
    out = rewrite_gallery(md, ["/x.webp", "/y.webp", "/z.webp"])
    assert out == "---\norder: 1\ngallery:\n  - /x.webp\n  - /y.webp\n  - /z.webp\ndatasheet: /d.pdf\n---\nBody\n"

def test_rewrite_gallery_requires_existing_list():
    with pytest.raises(ValueError):
        rewrite_gallery("---\norder: 1\n---\n", ["/x.webp"])

def test_products_cover_the_thirteen_wipotec_products():
    assert set(PRODUCTS) == {"ec-e", "hc-a", "hc-a-md", "hc-m", "hc-m-mdi", "hc-m-sl", "hc-ml",
                             "hc-sl", "hc-warehouse", "tqs-cp", "tqs-hc-a", "tqs-hc-a-te", "tqs-sp"}
    assert all("{n}" in p and "WithoutBackground" in p for _, p, _ in PRODUCTS.values())
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd application/infra && uv run pytest tests/test_wipotec_images.py -v`
Expected: FAIL (script file not found)

- [ ] **Step 3: Implement the helpers**

Script header copies `check-images.py` (`uv run --script`, `pillow>=13`, plus no other deps; use `urllib.request` for HTTP in Task 2). `crop_to_content`: bbox of `alpha.point(lambda v: 255 if v > alpha_threshold else 0)`, raise `ValueError` if `None`, margin `round(max(w, h) * margin_ratio)`, paste onto a transparent canvas. `encode_webp`: `thumbnail` to `max_side` (never enlarges), save `WEBP` with `quality=90, method=6, exact=False`; while over `max_bytes`, step quality down by 5 to a floor of 60, then shrink the side by 10% and retry. `rewrite_gallery`: replace the `gallery:` line and the ` -` lines directly below it.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd application/infra && uv run pytest tests/test_wipotec_images.py -v`
Expected: all PASS

- [ ] **Step 5: Commit**

```bash
git add application/infra/scripts/wipotec-images.py application/infra/tests/test_wipotec_images.py
git commit -m "feat(images): add wipotec render import helpers"
```

### Task 2: Download, convert and rewrite galleries

**Files:**

- Modify: `application/infra/scripts/wipotec-images.py` (add `fetch` and `main`)
- Create: `application/frontend/src/assets/equipment/<product>/<product>-{left,front,right}.webp` (39 files)
- Modify: `gallery:` in the 13 `application/frontend/src/content/equipment/<category>/<product>.ua.md`

**Interfaces:**

- Consumes: everything Task 1 produces.

- Produces: `fetch(cloud_path: str) -> bytes` (GET `https://cloud.wipotec.com/public.php/webdav/Business%20Units/` + `urllib.parse.quote(path)`, basic auth user `6VVNhjzlO6Wh3DQ`, empty password; constants `SHARE_TOKEN`, `WEBDAV_ROOT`); `main(argv) -> int` with `--sheet PATH` that also writes a contact sheet (one row per product, left/front/right) for review.

- [ ] **Step 1: Decide HC-M-SL numbering**

Download `HC-ML-SL_00/01/02_Digital_WithoutBackground.png` and look at them; set `numbers` for `hc-m-sl` so they read left, front, right. Check the other 12 the same way in Step 3.

- [ ] **Step 2: Implement `fetch` and `main`, then run it**

Run: `uv run application/infra/scripts/wipotec-images.py --sheet "$SCRATCH/sheet.png"`
Expected: 39 files written, 13 `.ua.md` galleries rewritten, exit 0.

- [ ] **Step 3: Review the contact sheet**

Every row must be left three-quarter, front, right three-quarter, with the whole shadow visible and the same margin. Fix any `numbers` entry that is wrong and run again.

- [ ] **Step 4: Run checks**

Run: `uv run application/infra/scripts/check-images.py application/frontend/src/assets/equipment`
Expected: no problems
Run: `cd application/frontend && bun run remark:check`
Expected: clean (if not, `bun run remark:write`)

- [ ] **Step 5: Commit**

```bash
git add application/infra/scripts/wipotec-images.py application/frontend/src/assets/equipment application/frontend/src/content/equipment
git commit -m "feat(images): use official wipotec renders for product galleries"
```

### Task 3: Remove old files and verify the site

**Files:**

- Delete: every `application/frontend/src/assets/equipment/**` file starting with `csm_` or `image_` that no longer appears in `src/` (expect 39: the 15 `csm_*` plus 24 `image_*` from the 8 replaced products)

- [ ] **Step 1: Delete unreferenced old files**

For each candidate, `grep -r "<filename>" application/frontend/src` must return nothing before `git rm`.

- [ ] **Step 2: Build**

Run: `cd application/frontend && bun run build`
Expected: succeeds with no missing-image errors.

- [ ] **Step 3: Look at it**

With `bun run preview`, open `/ua/catalogue/equipment/checkweigher/hc-a`, `/en/catalogue/equipment/track-and-trace/tqs-hc-a-te`, and the catalogue listing, in light and dark themes: gallery shows left, front, right; shadows visible on white; cards show the left view at a consistent size.

- [ ] **Step 4: Run the test suites**

Run: `make test` and `cd application/frontend && bun run check`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add -A application/frontend/src/assets/equipment
git commit -m "chore(images): remove replaced wipotec product images"
```
