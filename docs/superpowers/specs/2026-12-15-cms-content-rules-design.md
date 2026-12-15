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

### 3. Guard test

A test parses the CMS template and lists every field that is `required` (the default) and `i18n: true` in the `equipment` and `wiki` collections. It fails if one is not named in the shared rules. A new required localized field then cannot silently reopen the gap.

### 4. Relaxed tests

Remove the tests that fail on a legitimate editorial change:

- `has at least one product for every listed industry (read from ua files)`.
- `covers every category except catchweigher`.
- `offers only equipment slugs that exist, plus the form-only spare parts` stays, because it guards a dangling reference in code, not in the CMS.

Keep the tests that guard real breakage: unknown industry, category, city or image references, file naming and `file_name` matching.

### 5. Content fix

`faster-than-the-eye.en.md` has no body. It needs a real English translation of the Ukrainian article. It is a content change that needs the owner; until it exists the new wiki body check fails on purpose, so the plan lands the check only together with that text.

## Remaining gap (outside the code)

The CMS cannot see other files, so an editor can still delete or rename an item that another file references (a product behind a legacy redirect, an industry used by a product). The CMS uses editorial workflow, so each publish is a pull request and `ci.yml` already runs on it. The content from PR #215 reached `main` with a failing unit test, so a failing CI run did not stop the merge. Marking the CI jobs as required checks in GitHub branch protection blocks such a merge. That is a repository setting and is not part of this change.

## Testing

- Unit tests for each rule function, including both locales, whitespace-only values and an absent EN locale.
- Adapter tests for the Decap listener: runs on `preSave` and `prePublish`, ignores other collections, reports every problem in one message.
- The guard test above.
- `bun run ci` and `bun test` pass on the real content.
