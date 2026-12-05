# Search synonyms for catalogue pages

## Why

The Google check on 5 December 2026 showed the site missing from the first page for queries whose words are not on the site at all: "чеквейєр", "промисловий металодетектор", Russian queries such as "контрольно динамические весы", and buying phrases ("купити", "ціна", "Україна"). Many buyers in Ukraine search in Russian. The site stays in Ukrainian and English: no Russian version is planned.

## Goals

- Catalogue category and product pages carry the other names buyers search for: transliterations ("чеквейєр"), Russian forms ("металлодетектор", "контрольно-динамические весы"), and buying phrases ("купити в Україні", "ціна").
- Editors can change the lists in Decap CMS without a developer.

## Non-goals

- No Russian version of the site and no `/ru` pages.
- No changes to wiki or industry pages in this round.

## Anti-goals

- No text hidden from visitors (CSS-hidden blocks, matching colours, a different page for bots). Google treats that as spam, and the penalty can cover the whole domain.
- No keyword stuffing: a short list per page, not dozens of repeats.

## Approaches

- **A. Synonyms on the existing pages (chosen).** An optional list of other names per category and product, shown as a small "Також шукають" line at the bottom of the page and added to the structured data. The main name in `<title>` and the intro gets the most common variant in brackets.
- B. A few Russian landing pages under `/ru`. Strongest effect on Russian queries, but it is a partial Russian site to write and maintain, and thin pages risk being treated as doorway pages. Kept as a later option if Russian queries do not move within one to two months.
- C. Google Ads on Russian and buying queries. No code, but paid, not organic.

## Design

1. **Two new optional fields** (lists of strings): `searchTerms` (terms in the page's language) and `searchTermsRu` (Russian terms; two lists because Ukrainian and Russian spellings often cannot be told apart by their letters, and Russian terms need `lang="ru"`). They are added
   - per category in `src/data/equipment-types.json` (both `ua` and `en`);
   - per product in the `equipment` collection schema (`src/content.config.ts`);
   - in the CMS template (`src/pages/admin/_config.template.yml`) for both, as a list widget with a hint that explains its purpose.
1. **Visible line at the bottom of the page.** Category and product pages show, when the list is not empty, one small muted line above the footer: "Також шукають: чеквейєр, контрольно-динамические весы, купити чеквейєр в Україні". The label goes through `_()`, so English pages show "Also searched as:". Russian terms are wrapped in `<span lang="ru">` so screen readers pronounce them correctly. Plain text, no links, `text-xs text-muted-foreground`.
1. **Brackets in the main name.** The most common variant goes in brackets in the page `<title>` and at the start of the intro text, e.g. "Контрольні динамічні ваги (чеквейєри)". This is a content edit in the CMS (title and description fields), not code. The `<h1>` is the same `title` field, so it shows the brackets too.
1. **Structured data.** The terms are added to `keywords` of the WebPage node (catalogue page already builds `keywords` at `catalogue/equipment/[category]/index.astro:113`) and to `alternateName` of the Product node.
1. **LLM copies.** The `.md.ts` routes for categories and products include the same "Також шукають" line, so `/llms.txt` readers see it too.

## Starting content (to be corrected by the client)

| Category        | ua `searchTerms`                                                                                                                                      |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| checkweigher    | чеквейєр, контрольно-динамічні ваги, контрольно-динамические весы, чеквейер, купити контрольні ваги, ціна, Україна                                    |
| catchweigher    | кетчвейер, динамические весы для посылок, динамічне зважування посилок, купити                                                                        |
| metal-detectors | промисловий металодетектор, металлодетектор, металосепаратор, металлосепаратор для сыпучих продуктов, горловой металлодетектор, купити металодетектор |
| track-and-trace | серіалізація, агрегація, сериализация лекарственных средств, маркування лікарських засобів                                                            |

English pages get English variants ("checkweigher Ukraine", "buy checkweigher", "metal detector price"). Product pages start with the model name plus manufacturer ("WIPOTEC HC-A", "Wipotec HC-A ціна"). The `<title>` bracket variant is set for each category.

## Left to the builder

- Exact wording and position of the line within each page template.
- How the field reads in the CMS (list of strings vs. comma-separated text).
- Tests: unit test that the line renders only when the list is non-empty and that structured data carries the terms; run `bun run i18n` for the new label.

## Check after release

Repeat the 5 December query set four to six weeks after deploy and compare positions.
