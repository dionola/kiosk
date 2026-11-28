/**
 * Regenerates data/menu.json from data/menu.source.json.
 *   pnpm menu:build
 * The output is committed; a unit test fails if it drifts from the source.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { normalizeMenu } from '../src/menu/normalize'

const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data')
const source = JSON.parse(readFileSync(path.join(dataDir, 'menu.source.json'), 'utf8'))
const { menu, report } = normalizeMenu(source)

writeFileSync(path.join(dataDir, 'menu.json'), `${JSON.stringify(menu, null, 2)}\n`)
console.log(
  `menu.json: ${menu.categories.length} categories, ${menu.items.length} items, ${Object.keys(menu.optionGroups).length} option groups ` +
    `(skipped ${report.skippedCombos.length} combos, ${report.skippedDuplicates.length} duplicates)`,
)
