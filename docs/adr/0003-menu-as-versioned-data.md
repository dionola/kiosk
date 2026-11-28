# 0003: The menu is versioned data in the repo

**Status:** Accepted

## Context
The source menu is a scraped JSON file with duplicate ids and names, combos encoded in names, and
option templates that reuse a choice at different prices. The prototype seeded it into a database
with heuristics and lost information along the way (required flags, per-template prices).

## Decision
A build-time normalizer (`packages/core/src/menu/normalize.ts`) converts `menu.source.json` into the
kiosk's own validated model (`menu.json`, committed). It has option groups with rules and their own
prices, ids that are slugs, and spicy splits. The app bundles `menu.json`; there is no menu table and no seeding.

## Consequences
- Price and rule changes are reviewed in git and covered by tests (`menu.test.ts` also fails on drift).
- A price change needs a deploy. When an admin UI is added, a `MenuRepository` (DynamoDB) can replace
  `loadCatalog()` behind the same `Catalog` interface.
- The system prompt is stable per menu version, which makes it ideal for prompt caching.
