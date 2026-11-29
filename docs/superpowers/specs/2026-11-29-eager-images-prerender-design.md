# Eager images, working skeletons, catalogue prerender

Date: 2026-11-29. Size: a small change (short design).

## Intent

A visitor should never watch a picture or a catalogue page load. Pictures start downloading as
soon as the page opens, not when they scroll into view. A picture that is still on its way
shows a pulsing gray block, never its alt text. Catalogue and industry pages are ready before
the click.

## Current state

- Most pictures are `loading="lazy"`; the first row of product and wiki cards, the product
  gallery stage and the wiki cover are eager.
- Skeleton (`src/lib/skeleton-on.js`, `src/lib/image-skeleton.ts`, `global.css`) hides a
  loading picture with `opacity: 0`, but skips `loading="eager"` pictures (LCP rule). Result as
  the user saw it: the skeleton never appears and alt text flashes. Likely cause: eager pictures
  are never hidden so their alt text shows while loading; lazy ones usually finish before they
  are reached. To be confirmed in the browser before fixing.
- `prefetch: { prefetchAll: true, defaultStrategy: "hover" }`: HTML only, on hover or tap.

## Goals

- Every picture on a page starts loading at page load.
- One skeleton rule for every picture, eager included: gray pulsing block, no alt text, no
  broken-image icon, until the picture has loaded.
- Links to `/{lang}/catalogue/equipment/...` and `/{lang}/catalogue/industry/...` are fully
  prerendered (images included) in Chromium browsers on hover.

## Non-goals and anti-goals

- No change to other links: they keep today's hover prefetch.
- Anti-goal: losing PageSpeed 98 to 100 (`docs/info/pagespeed.md`). The LCP picture must still
  paint as its bytes arrive and win the bandwidth.
- Anti-goal: content hidden without JavaScript.

## Approaches

Pictures:

- Eager in the HTML, low priority (picked first, then dropped). Every `<Image>` gets
  `loading="eager"`; the LCP picture keeps `fetchpriority="high"`, every other one gets
  `fetchpriority="low"`. Built and measured: home went from 84 to 77 in Lighthouse mobile and
  LCP from 4.0 s to 5.3 s, because 73 low-priority pictures still share the connection with the
  main one.
- **Lazy in the HTML, switched to eager after `load` (picked by the user after that
  measurement).** First-screen pictures stay eager; every other picture is
  `loading="lazy" fetchpriority="low"` in the HTML, and a script sets them all to eager once
  the page's `load` event has fired. The first screen loads as before; the rest download right
  after, before the visitor scrolls.

Pages:

- **B. Speculation rules prerender on hover for catalogue and industry links (picked).**
  Instant click with images, Chromium only; Safari and Firefox keep hover prefetch.
- A. `viewport` prefetch: HTML only, every browser (not picked).

## Design

1. Pictures: first-screen pictures (the main picture, the first row of cards) are
   `loading="eager"`, the main one with `fetchpriority="high"`. Every other picture is
   `loading="lazy" fetchpriority="low"`. After the window `load` event, a script in the
   `Layout.astro` bundle sets every `img[loading="lazy"]` to `loading="eager"`, so they all
   download without a scroll. Without JavaScript they stay natively lazy.
1. Skeleton: stop hiding pictures with `opacity: 0`. While `.skeleton:not([data-loaded])`, the
   picture stays at full opacity but its alt text is invisible (`color: transparent`, and
   whatever each engine needs to drop the broken-image icon and alt box). The wrapper's gray
   background shows through the empty picture until pixels arrive. Remove the eager exception.
   Keep `skeleton-on.js` ending the skeleton on `load`/`error`, and keep the no-JavaScript
   behaviour (nothing changes without `html.skeleton-on`). The fade-in transition on load can go
   or stay, the builder's call, as long as it does not start the LCP picture at opacity 0.
1. Prerender: an inline `<script type="speculationrules">` in `Layout.astro` with a `prerender`
   rule matching `/*/catalogue/equipment/*` and `/*/catalogue/industry/*`, eagerness
   `moderate`. Astro's `experimental.clientPrerender` is not used: it would turn every prefetch
   into a prerender.
1. Update `AGENTS.md`, `docs/info/pagespeed.md` and the skeleton comments to the new rules (first
   screen eager, the rest lazy until `load` and then eager, skeleton hides alt text not the
   picture).

## Constraints

- Plerdy and the map stay on-demand. A prerendered page must not count as an input for Plerdy
  (it loads on real input only, so it should not, but check).
- Tests to update: `tests/e2e/skeleton.e2e.ts`, `tests/e2e/weight.e2e.ts` (page weight will
  grow), `tests/config/astro-config.test.ts` if prefetch config changes.

## Left to the builder

- Confirm the alt-text root cause in Chromium, Firefox and WebKit before changing CSS.
- Exact CSS for hiding alt text and the broken-image icon per engine.
- Run a production build and PageSpeed (or Lighthouse) on the home, a catalogue category and a
  product page; if the score drops below 98, report back before going further.
- New page-weight budget numbers.
