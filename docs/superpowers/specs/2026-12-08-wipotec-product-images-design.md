# WIPOTEC product images from the official cloud

## Intent

Replace every WIPOTEC product picture on the site with the official renderings from the WIPOTEC
partner cloud (`https://cloud.wipotec.com/index.php/s/6VVNhjzlO6Wh3DQ`, `Business Units/...`).
They are good quality and already have no background. Goals: one source, WebP, consistent file
names, and the same angle order on every product.

## Goals

- Every WIPOTEC product gallery uses the official "Digital_WithoutBackground" renders, shadows and
  floor reflection included.
- The same three angles in the same order everywhere: `left` (WIPOTEC `_01`, front-left
  three-quarter), `front` (`_02`), `right` (`_03`, front-right three-quarter). The left view is the
  first picture, so it is the catalogue card and homepage picture for every product.
- Consistent names: `src/assets/equipment/<product>/<product>-left.webp`, `-front.webp`,
  `-right.webp`.
- Pictures fit their frame: cropped to the machine and its shadow, with the same margin on every
  product.

## Non-goals

- Mesutronic metal detectors and the spare-parts page: not in the WIPOTEC cloud, left as they are.
- No change to the gallery or card components.
- Products the site does not sell (EC-E-SL, HC-A-IS, ...) are not added.

## Anti-goals

- Upscaled or blurry pictures: never enlarge beyond the source pixels.
- A white box in dark mode, or tinted colours (the CMYK "Print" files): not used.

## Approaches

1. **"Without background" PNGs everywhere (chosen).** True transparency, consistent in light and
   dark, shadows kept. After cropping most machines are about 400 x 700 px, softer than the current
   HC-A, HC-M and EC-E files (about 800 x 1250) in the zoom view.
1. **"Print" JPGs where available.** About twice the pixels, but a white background (white box on
   dark-mode cards) and a green tint from CMYK conversion. Not every product has them.
1. **Cut the background out of the Print files ourselves.** Dropped: the soft shadows make the
   cutout unreliable, and WIPOTEC already did it.

The human picked approach 1 and asked to keep shadows.

## Product to source mapping

Each product keeps the variant it shows today (checked against the current pictures).

| Product (content slug)      | Cloud folder and file pattern (`0N` = 01, 02, 03)                                                                            |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| checkweigher/ec-e           | `CW/EC-E/Pictures/Digital/EC-E_0N_Digital_WithoutBackground.png`                                                             |
| checkweigher/hc-a           | `CW/HC-A/Pictures/HC-A Basis Food/Digital/HC-A_0N_SRB_79002805_Digital_WithoutBackground.png`                                |
| checkweigher/hc-a-md        | `CW/HC-A-MD/Pictures/Digital/HC-A with MD_0N_SRA_04560233_Digital_WithoutBackground.png`                                     |
| checkweigher/hc-m           | `CW/HC-M/Pictures/Digital/HC-M_0N_Digital_WithoutBackground.png`                                                             |
| checkweigher/hc-m-mdi       | `CW/HC-M-MDi/Pictures/Digital/HC-M-MDi_0N_SRA_79001774_Digital_WithoutBackground.png`                                        |
| checkweigher/hc-m-sl        | `CW/HC-M-SL/Pictures/Digital/HC-ML-SL_0N_Digital_WithoutBackground.png` (numbered 00 to 02)                                  |
| catchweigher/hc-ml          | `M&L/HC-ML/Pictures/HC-ML_0N_72102478_Digital_WithoutBackground.png`                                                         |
| catchweigher/hc-sl          | `M&L/HC-SL/Pictures/HC-SL_0N_Digital_WithoutBackground.png`                                                                  |
| catchweigher/hc-warehouse   | `M&L/HC-Warehouse/Pictures/HC-Warehouse_72105245_0N_SRB_Digital_WithoutBackground.png`                                       |
| track-and-trace/tqs-cp      | `TT/TQS-CP/Pictures/Digital/TQS-CP_MP-EXT6_0N_SRA_77010040_Digital_WithoutBackground.png`                                    |
| track-and-trace/tqs-hc-a    | `TT/TQS-HC-A/Pictures/TQS-HC-A_04515100/Digital/TQS-HC-A_0N_SRA_4515100_Digital_WithoutBackground.png`                       |
| track-and-trace/tqs-hc-a-te | `TT/TQS-HC-A/Pictures/TQS-HC-A-TAMPER-EVIDENT_70015055/Digital/TQS-HC-A_TE_EU_0N_SRA_70015055_Digital_WithoutBackground.png` |
| track-and-trace/tqs-sp      | `TT/TQS-SP/Pictures/Digital/TQS-SP_EU_FT_0N_SRA_70015060_Digital_WithoutBackground.png`                                      |

## How it is built

- A repeatable script, `application/infra/scripts/wipotec-images.py` (run with `uv run`, next to
  `check-images.py`; tests in `application/infra/tests`), holds the mapping above. It downloads the PNGs from the public share over
  WebDAV (`https://cloud.wipotec.com/public.php/webdav/`, user = share token, no password), crops
  each to its alpha bounds (shadow included), adds the same margin on every side, and writes WebP
  with alpha. Output stays at most 1600 px and 300 KB, never upscaled.
- The `gallery` lists in the products' `.ua.md` files (the `.en.md` files fall back to them) are
  rewritten to the new paths in `left, front, right` order.
- Old WIPOTEC files that nothing references any more (`csm_*`, `image_*`) are deleted.

## Left to the builder

- Margin size (suggest about 4% of the longer side) and WebP quality, as long as the size limits
  hold.
- Verify the angle of each `_0N` file visually; HC-M-SL is numbered 00 to 02, so check which one is
  left, front and right.
- Visual check of a product page and the catalogue in both languages and both themes, then
  `check-images.py` and `bun run check`.
