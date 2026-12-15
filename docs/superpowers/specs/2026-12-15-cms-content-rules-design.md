# CMS content rules: nothing the CMS publishes can fail CI

## Problem

The CMS commit "Create: Equipment Product comscale" (#215) put a product on `main` whose English file had no `description`. The unit test `gives every product a description` then failed. The field is `required: true` and `i18n: true`, so the editor did not bypass anything: Decap validates `required` only for the locale tab that is open. The editor saved from the UA tab and never opened EN.

`src/cms/required-titles.ts` already closes this gap for `title` (and, since the last change, `description`). Other rules that the tests enforce on CMS-edited content have no CMS counterpart, so the same kind of failure is still possible.

## Goal

Anything Decap lets an editor save or publish keeps the unit tests green. Where the CMS cannot know (rules that span files), the test must not fail on a legitimate editorial change.

## Audit

Content rules the tests enforce, and what the CMS does today:

| Rule                                                   | CMS today                                                                                         |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| Equipment and wiki: title and description in UA and EN | Checked by `required-titles.ts`                                                                   |
| Wiki: body in UA and EN                                | `required: true`, validated for the open tab only (`faster-than-the-eye.en.md` has no body today) |
| Category and industry: description in UA and EN        | `required: false`                                                                                 |
| Category and industry: same items in UA and EN         | Not checked (one file holds both languages, matched by position)                                  |
| Category and industry: unique slugs                    | Not checked (slug comes from the EN title; two equal titles collide)                              |
| City: lat 44-53, lng 22-41                             | No `min` or `max`                                                                                 |
| Company geo: lat 44-53, lng 22-41                      | No `min` or `max`                                                                                 |
| City: unique English name                              | Not checked                                                                                       |

Rules that span files and that the CMS cannot check (a deleted or renamed item that something else points to):

- An industry with no product (`has at least one product for every listed industry`).
- A new category missing from the contact form constant (`covers every category except catchweigher`).
- A deleted or renamed city, industry, category, product or wiki article that a partner, product, article or legacy redirect still references.

## Design

### 1. Shared rules module

New `src/cms/content-rules.ts`: pure functions, no Decap or Astro imports. Each takes plain data and returns a list of problems, each naming the field and the language.

- `entryProblems(collection, entry)`: for `equipment` and `wiki`, title and description non-empty in UA and EN; for `wiki` also body non-empty in UA and EN. This replaces the logic in `required-titles.ts`.
- `taxonomyProblems(data)`: for the `equipment-types` and `industries` files, UA and EN have the same number of items, each has a non-empty title and description, and the effective slugs (existing slug, else the slug made from the EN title) are unique.
- `cityProblems(data)`: English names are unique.

`src/cms/required-titles.ts` becomes a thin Decap adapter: it reads the Immutable entry, calls the rules, and throws one error that lists every problem. It is registered for `preSave` and `prePublish`, as now, and now also covers the `equipment-categories` and `site-data` collections. The file is renamed `content-rules-listener.ts`.

The same functions are imported by `tests/data/integrity.test.ts`, which runs them over the real files in `src/content` and `src/data`. The CMS and the tests therefore apply one definition of each rule.

### 2. Config tightening (`_config.template.yml`)

- Category and industry `description`: `required: true`.
- Latitude and longitude of the cities and of the company geo: `min` and `max` with the bounds the tests use (lat 44-53, lng 22-41).
- Company `priceRange` becomes required (a test asserts it is non-empty), and each `sameAs` link gets the `http(s)://` pattern the test asserts.

### 3. Guard test

A test parses the CMS template and lists every field that is `required` (the default) and `i18n: true` in the `equipment` and `wiki` collections. It fails if one is not named in the shared rules. A new required localized field then cannot silently reopen the gap.

### 4. Tests must tolerate any edit the CMS allows

There is no branch protection (it would also block deleting images), so the only defence is that a test never fails because of a legitimate CMS edit. Every test that reads live content falls into one of three groups.

**Pinned to a value an editor can change.** These compare against today's content. They are rewritten to check the shape of the data, or to compare against the data file itself:

- `integrity.test.ts`: exact company names (`OS-Technology Ukraine`, `ОС-Технолоджи Україна`, and the short names).
- `llms.test.ts`: contact person, phone, Facebook URL and city in the contact page copy.
- `about.test.ts` and `partners-data.test.ts`: Kyiv, Lviv, Odesa and Vinnytsia hubs, the Roshen client, and totals above fixed numbers.
- `geocoding.test.ts`: Kyiv and Vinnytsia coordinates.

**Editorial or reference hygiene.** The code already copes when these are violated (a missing image or city logs a warning and is skipped; an unknown industry or category is filtered out), so a failing test would not be catching a break. They are removed from `bun test` and reported by a new non-failing script, `bun run check:content`, which prints `::warning::` lines in CI and always exits 0:

- an industry with no product, and a category missing from the contact form constant;
- an unknown industry, category or city reference, and a gallery, cover or logo image that does not exist;
- a legacy redirect that points to a page that no longer exists.

**Real breakage.** These stay as tests because the CMS enforces them (file naming, `file_name` equal to the base name, a UA and EN pair for each file, the content schema, and the shared rules above).

The Playwright e2e tests also pin `hc-a`, `load-cell`, `food-beverage` and a wiki card count of 3. They run on pull requests and after a deploy. Making them content-independent needs fixture content and is a separate piece of work, so it is not part of this change.

### 5. Content fix

`faster-than-the-eye.en.md` has no body. It needs a real English translation of the Ukrainian article. Until it exists the wiki body rule fails on purpose, so the plan lands that rule last, together with the text.

## Cross-file edits the CMS cannot stop

An editor can still delete or rename an item that another file references. With section 4 this no longer fails any test: the build skips or filters the dangling reference and `check:content` reports it.

## Testing

- Unit tests for each rule function, including both locales, whitespace-only values and an absent EN locale.
- Adapter tests for the Decap listener: runs on `preSave` and `prePublish`, ignores other collections, reports every problem in one message.
- The guard test above.
- `bun run ci` and `bun test` pass on the real content.
