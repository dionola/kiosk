import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { resolveLine } from '../src/cart/operations'
import { catalog } from './fixtures'

const cases = JSON.parse(
  readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'evals', 'cases.json'), 'utf8'),
) as Array<{ id: string; setup?: unknown[]; expect: { cart?: Array<{ itemId: string; quantity: number; selections?: Record<string, string[]>; spicyPieces?: number }> } }>

/** Keeps the eval set honest: every expected cart must be valid against the current menu. */
describe('eval cases', () => {
  it('have unique ids', () => {
    expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length)
  })

  for (const c of cases) {
    it(`${c.id}: expected lines and setup are valid`, () => {
      for (const line of [...(c.setup ?? []), ...(c.expect.cart ?? [])] as Parameters<typeof resolveLine>[1][]) {
        expect(() => resolveLine(catalog, line)).not.toThrow()
      }
    })
  }
})
