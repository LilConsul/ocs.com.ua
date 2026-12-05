# Search Synonyms Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Catalogue category and product pages carry the other names buyers search for (transliterations, Russian forms, buying phrases), visible in a small "Також шукають" line and in structured data, editable in Decap CMS.

**Architecture:** Two optional string lists per category (in `src/data/equipment-types.json`) and per product (frontmatter): `searchTerms` (terms in the page's language) and `searchTermsRu` (Russian terms, wrapped in `lang="ru"`). A small helper cleans the lists; one Astro component renders the line; the category page adds the terms to WebPage `keywords`, the product page to Product `alternateName`; the Markdown copies for LLMs list them too.

**Tech Stack:** Astro 7, Tailwind 4, Bun test, Decap CMS template, PO-file i18n.

**Spec:** `docs/superpowers/specs/2026-12-05-search-synonyms-design.md`

All paths below are relative to `application/frontend/` unless they start with `docs/`. Run commands from `application/frontend/`.

## Global Constraints

- No text hidden from visitors: no `hidden`, `sr-only`, `display:none`, same-colour text or bot-only markup for the terms.
- No Russian pages, no `/ru` routes.
- UI text through `_()` inline pattern; after adding `_()` run `bun run i18n`, fill `msgstr` in `locales/ua.po`, run `bun run i18n` again.
- Label copy: English "Also searched as:", Ukrainian "Також шукають:".
- Line style: one plain-text line, `text-xs text-muted-foreground`, no links, placed at the end of `<main>` content above the footer.
- No emojis anywhere; commit messages `type(scope): subject`, lowercase, imperative, at most 72 characters, no Co-Authored-By lines.
- `bun run check:fix` before every commit.

## Review Focus

- Empty or missing lists (most existing entries): no line, no empty `alternateName`/`keywords` additions, no "Також шукають:" with nothing after it.
- Whitespace-only, duplicate or null entries from the CMS (`["", "  ", "чеквейєр", "Чеквейєр"]`): dropped and de-duplicated case-insensitively, first spelling kept.
- A term identical to the page title: dropped from the list (it adds nothing).
- English pages with only `searchTermsRu` set: the line still renders the Russian terms (data decides, not the locale).
- `null` from the CMS for the whole field (`searchTerms: null`): schema accepts it, treated as empty.

______________________________________________________________________

### Task 1: Data layer (schema, helper, CMS fields, structured data, Markdown copies)

**Files:**

- Create: `src/lib/search-terms.ts`
- Create: `tests/lib/search-terms.test.ts`
- Modify: `src/content.config.ts` (equipment schema)
- Modify: `src/lib/content-utils.ts` (`EquipmentType` interface)
- Modify: `src/lib/structured-data/product.ts` (`ProductSchemaInput`, `productSchema`)
- Modify: `src/lib/llms.ts` (`productMarkdown`, `categoryMarkdown`)
- Modify: `src/pages/admin/_config.template.yml` (category fields near line 330, product fields near line 480)
- Test: `tests/lib/structured-data.test.ts`, `tests/lib/llms.test.ts`

**Interfaces:**

- Produces:

  - `export interface SearchTerms { terms: string[]; termsRu: string[] }`
  - `export function cleanTerms(list: readonly (string | null | undefined)[] | null | undefined, exclude?: string): string[]` - trims, drops empty, drops entries equal (case-insensitive) to `exclude`, de-duplicates case-insensitively keeping first spelling, preserves order.
  - `export function getSearchTerms(source: { searchTerms?: readonly (string | null)[] | null; searchTermsRu?: readonly (string | null)[] | null }, title?: string): SearchTerms` - applies `cleanTerms` to both lists with `exclude = title`; a Russian term also present in `terms` is dropped from `termsRu`.
  - `export function flatTerms(t: SearchTerms): string[]` - `[...t.terms, ...t.termsRu]`.
  - `EquipmentType` gains `searchTerms?: string[] | null; searchTermsRu?: string[] | null`.
  - Equipment frontmatter gains `searchTerms` and `searchTermsRu`: `z.array(z.string().nullish()).nullish()`.
  - `ProductSchemaInput` gains `alternateName?: string[] | null`; emitted as `alternateName` only when non-empty (else `undefined`, which `cleanSchema` strips).

- [ ] **Step 1: Write failing tests** in `tests/lib/search-terms.test.ts`:

  - `cleanTerms(["", "  ", " чеквейєр ", "Чеквейєр", null])` equals `["чеквейєр"]`
  - `cleanTerms(["Кетчвейєри", "кетчвейер"], "кетчвейєри")` equals `["кетчвейер"]`
  - `cleanTerms(null)` and `cleanTerms(undefined)` equal `[]`
  - `getSearchTerms({ searchTerms: ["чеквейєр"], searchTermsRu: ["чеквейєр", "чеквейер"] })` equals `{ terms: ["чеквейєр"], termsRu: ["чеквейер"] }`
  - `getSearchTerms({})` equals `{ terms: [], termsRu: [] }`
  - `flatTerms({ terms: ["a"], termsRu: ["b"] })` equals `["a", "b"]`

  In `tests/lib/structured-data.test.ts` (productSchema describe): `productSchema({ ...productBase, alternateName: ["чеквейєр"] }).alternateName` equals `["чеквейєр"]`; with `alternateName: []` it is `undefined`.

  In `tests/lib/llms.test.ts`: a product fixture with `searchTerms: ["чеквейєр"], searchTermsRu: ["чеквейер"]` makes `productMarkdown` contain `"- Also searched as: чеквейєр, чеквейер"` for an `en` entry (use the label from `_("Also searched as")`); a fixture without terms contains no `"Also searched as"`. Same pair for `categoryMarkdown` with a category object carrying `searchTerms`.

- [ ] **Step 2: Run** `bun test tests/lib/search-terms.test.ts tests/lib/structured-data.test.ts tests/lib/llms.test.ts` - Expected: FAIL (module not found / missing field).

- [ ] **Step 3: Implement** `src/lib/search-terms.ts`; extend `content.config.ts`, `EquipmentType`, `productSchema`. In `llms.ts` add one fact line `- ${_("Also searched as")}: ${flatTerms(...).join(", ")}` to the facts list of `productMarkdown` and to the bullet list of `categoryMarkdown`, only when non-empty (pass the title as `exclude`).

- [ ] **Step 4: CMS template.** Add to the category list fields (after Description) and to the product fields (after Description), both `i18n: true`, `required: false`:

  - `{ label: "Other names (search)", name: "searchTerms", widget: "list", hint: "Other names buyers type into Google, in this page's language: spellings, transliterations, phrases like 'купити ... в Україні'. Shown in a small line at the bottom of the page. Keep it short: 3 to 8 entries." }`
  - `{ label: "Other names in Russian (search)", name: "searchTermsRu", widget: "list", hint: "The same, as Russian-speaking buyers search, e.g. 'контрольно-динамические весы'. Shown in the same line." }`
    If `tests/cms` or `tests/config/consistency.test.ts` checks template fields against the schema, keep it green.

- [ ] **Step 5: Run** `bun run i18n` (adds "Also searched as"), set its `msgstr` in `locales/ua.po` to `Також шукають`, run `bun run i18n` again. Then `bun test` - Expected: all PASS.

- [ ] **Step 6: Commit** after `bun run check:fix`: `feat(frontend): add search terms fields for catalogue pages`

### Task 2: Visible line on category and product pages, structured data wiring

**Files:**

- Create: `src/components/catalogue/SearchTerms.astro`
- Modify: `src/pages/[lang]/catalogue/equipment/[category]/index.astro`
- Modify: `src/pages/[lang]/catalogue/equipment/[category]/[slug].astro`
- Test: `tests/config/search-terms-pages.test.ts` (source-level checks, same style as other `tests/config` tests)

**Interfaces:**

- Consumes: `getSearchTerms`, `flatTerms`, `SearchTerms` from Task 1; `ProductSchemaInput.alternateName`.

- Produces: `SearchTerms.astro` with props `{ lang: Lang; terms: SearchTerms }`; renders nothing when both lists are empty.

- [ ] **Step 1: Write failing test** `tests/config/search-terms-pages.test.ts`, reading files as text:

  - both page files import `SearchTerms` from `@/components/catalogue/SearchTerms.astro` and render `<SearchTerms`
  - category page passes `flatTerms(` into the `keywords` array of `collectionPageSchema`
  - product page passes `alternateName:` to `productSchema`
  - `SearchTerms.astro` contains `lang="ru"`, `text-xs`, `text-muted-foreground`, `_("Also searched as")`, and contains none of `hidden`, `sr-only`, `display: none`, `display:none`

- [ ] **Step 2: Run** `bun test tests/config/search-terms-pages.test.ts` - Expected: FAIL.

- [ ] **Step 3: Implement the component.** Markup: a `<p>` inside a container matching the page width (`px-edge-margin mx-auto max-w-[1600px]`, small vertical padding), text `{_("Also searched as")}: ` then `terms.terms` joined by ", ", then each `termsRu` item in `<span lang="ru">`, comma-separated across both lists. Returns nothing when `flatTerms(terms).length === 0`.

- [ ] **Step 4: Wire the pages.**

  - Category page: `const searchTerms = getSearchTerms(categoryData ?? {}, categoryData?.title)`; append `...flatTerms(searchTerms)` to the `keywords` array; render `<SearchTerms lang={lang as Lang} terms={searchTerms} />` after `</CatalogueBand>`.
  - Product page: `const searchTerms = getSearchTerms(product.data, title)`; pass `alternateName: flatTerms(searchTerms)` to `productSchema`; render `<SearchTerms ... />` after `<RelatedEquipment ... />`.

- [ ] **Step 5: Run** `bun test` and `bun run build` - Expected: PASS, build succeeds. Visual check: `bun run dev`, open a category page with terms (after Task 3, or temporarily add a term locally and revert) in `/ua` and `/en`, light and dark.

- [ ] **Step 6: Commit** after `bun run check:fix`: `feat(frontend): show search terms line on catalogue pages`

### Task 3: Seed content

**Files:**

- Modify: `src/data/equipment-types.json`
- Modify: product files in `src/content/equipment/*/` (`*.ua.md` and `*.en.md`)
- Test: `tests/data/integrity.test.ts`

**Interfaces:**

- Consumes: field names `searchTerms`, `searchTermsRu` from Task 1.

- [ ] **Step 1: Write failing test** in `tests/data/integrity.test.ts`: every `ua` category with products (`checkweigher`, `catchweigher`, `metal-detectors`, `track-and-trace`) has non-empty `searchTerms` and `searchTermsRu`; every `en` one of them has non-empty `searchTerms`; no list in any category or product exceeds 10 entries.

- [ ] **Step 2: Run** `bun test tests/data/integrity.test.ts` - Expected: FAIL.

- [ ] **Step 3: Categories** (`equipment-types.json`). `ua`:

  - checkweigher: title `Контрольні динамічні ваги (чеквейєри)`; `searchTerms`: `чеквейєр`, `контрольно-динамічні ваги`, `купити контрольні ваги в Україні`, `контрольні ваги ціна`; `searchTermsRu`: `контрольно-динамические весы`, `чеквейер`, `контрольные весы купить`
  - catchweigher: `searchTerms`: `кетчвейер`, `динамічне зважування посилок`, `ваги для посилок на конвеєрі`; `searchTermsRu`: `динамические весы для посылок`, `кетчвейер`
  - metal-detectors: `searchTerms`: `промисловий металодетектор`, `металосепаратор`, `горловий металодетектор`, `купити металодетектор`; `searchTermsRu`: `металлодетектор промышленный`, `металлосепаратор для сыпучих продуктов`, `горловой металлодетектор`
  - track-and-trace: `searchTerms`: `серіалізація лікарських засобів`, `агрегація`, `маркування лікарських засобів`; `searchTermsRu`: `сериализация лекарственных средств`, `агрегация`

  `en` (only `searchTerms`): checkweigher `checkweigher Ukraine`, `buy checkweigher`, `dynamic checkweigher`; catchweigher `catchweigher Ukraine`, `parcel weighing`; metal-detectors `industrial metal detector Ukraine`, `metal separator for bulk products`, `free-fall metal detector`; track-and-trace `pharmaceutical serialization Ukraine`, `aggregation`.

  The checkweigher description starts with the bracket form: `Контрольні динамічні ваги (чеквейєри) — це ...`. Do not rename the `en` checkweigher title.

- [ ] **Step 4: Products.** Each `*.ua.md`: `searchTerms` with `<Manufacturer> <Model>` and `<Model> ціна` (e.g. `WIPOTEC HC-A`, `HC-A ціна`); `searchTermsRu` with `<Model> купить`. Each `*.en.md`: `searchTerms` with `<Manufacturer> <Model>`, `<Model> price Ukraine`. Manufacturer from the file's `manufacturer` field or the category (checkweigher/catchweigher/track-and-trace are WIPOTEC, metal-detectors are Mesutronic). Then `bun run remark:write`.

- [ ] **Step 5: Run** `bun test` and `bun run build` - Expected: PASS. Spot-check `dist/client/ua/catalogue/equipment/checkweigher/index.html` contains `Також шукають` and `lang="ru"`.

- [ ] **Step 6: Commit** after `bun run check:fix`: `feat(content): seed search terms for catalogue pages`

### Task 4: Docs

**Files:**

- Modify: `docs/info/development.md` (content and CMS section)

- [ ] **Step 1:** Add a short paragraph: what `searchTerms`/`searchTermsRu` are for, where they show, that they must stay visible (no hidden text), 3 to 8 entries.

- [ ] **Step 2: Commit:** `docs: describe search terms fields`
