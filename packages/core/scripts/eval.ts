/**
 * Ordering-agent eval: runs real conversations against Amazon Bedrock and
 * checks the resulting cart (not the wording). Needs AWS credentials with
 * Bedrock access; tools run in-process against an in-memory store.
 *
 *   pnpm eval                       # all cases
 *   pnpm eval -- --only spicy-split # one case
 *   pnpm eval -- --min-score 0.9    # non-zero exit below 90%
 *   BEDROCK_MODEL_ID=... pnpm eval  # compare models
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Cart, LineRequest } from '../src/index'
import { createContainer } from '../src/container'
import { readConfig } from '../src/config'

interface ExpectedLine {
  itemId: string
  quantity: number
  selections?: Record<string, string[]>
  spicyPieces?: number
}
interface EvalCase {
  id: string
  setup?: LineRequest[]
  turns: string[]
  expect: { cart?: ExpectedLine[]; cartUnchanged?: boolean; asksQuestion?: boolean }
}

const here = path.dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : undefined
const minScore = args.includes('--min-score') ? Number(args[args.indexOf('--min-score') + 1]) : 0
const cases = (JSON.parse(readFileSync(path.join(here, '..', 'evals', 'cases.json'), 'utf8')) as EvalCase[]).filter(
  (c) => !only || c.id === only,
)

function lineMatches(expected: ExpectedLine, actual: Cart['lines'][number]) {
  if (expected.itemId !== actual.itemId || expected.quantity !== actual.quantity) return false
  if (expected.spicyPieces !== undefined && expected.spicyPieces !== (actual.spicyPieces ?? 0)) return false
  if (expected.selections) {
    const got: Record<string, string[]> = {}
    for (const s of actual.selections) (got[s.groupId] ??= []).push(s.optionId)
    // Groups not mentioned in the expectation may hold defaults (e.g. chicken type).
    for (const [group, ids] of Object.entries(expected.selections)) {
      if (JSON.stringify([...(got[group] ?? [])].sort()) !== JSON.stringify([...ids].sort())) return false
    }
    const optionalChosen = actual.selections.filter((s) => !(s.groupId in expected.selections!) && s.groupId !== 'chicken-type')
    if (optionalChosen.length > 0) return false
  }
  return true
}

function cartMatches(expected: ExpectedLine[], cart: Cart) {
  if (expected.length !== cart.lines.length) return false
  const remaining = [...cart.lines]
  return expected.every((e) => {
    const index = remaining.findIndex((a) => lineMatches(e, a))
    if (index < 0) return false
    remaining.splice(index, 1)
    return true
  })
}

const signature = (cart: Cart) => JSON.stringify(cart.lines.map((l) => [l.itemId, l.quantity, l.selections.map((s) => s.optionId), l.spicyPieces]))

async function run() {
  const config = readConfig({ ...process.env, KIOSK_STORE: 'memory', KIOSK_TOOL_EXECUTOR: 'local', KIOSK_AI: 'bedrock', KIOSK_VOICE: 'disabled' })
  console.log(`Model ${config.BEDROCK_MODEL_ID} in ${config.AWS_REGION}, ${cases.length} cases\n`)
  const results = []
  let inputTokens = 0
  let outputTokens = 0
  let cacheRead = 0

  for (const testCase of cases) {
    const container = createContainer(config)
    const sessionId = `eval_${testCase.id}_${Date.now()}`.slice(0, 64)
    for (const line of testCase.setup ?? []) await container.cart.addLine(sessionId, line)
    const before = signature(await container.cart.get(sessionId))

    const replies: string[] = []
    let failure: string | undefined
    for (const turn of testCase.turns) {
      const result = await container.agent!.respond(sessionId, turn)
      replies.push(result.reply)
      inputTokens += result.usage.inputTokens
      outputTokens += result.usage.outputTokens
      cacheRead += result.usage.cacheReadInputTokens
      if (result.degraded) failure = 'agent degraded (model error or loop)'
    }
    const cart = await container.cart.get(sessionId)
    const e = testCase.expect
    if (!failure && e.cart && !cartMatches(e.cart, cart)) failure = `cart mismatch: ${signature(cart)}`
    if (!failure && e.cartUnchanged && signature(cart) !== before) failure = `cart changed: ${signature(cart)}`
    if (!failure && e.asksQuestion && !replies.at(-1)?.includes('?')) failure = 'expected a clarifying question'

    results.push({ id: testCase.id, pass: !failure, failure, replies })
    console.log(`${failure ? '✗' : '✓'} ${testCase.id}${failure ? `  — ${failure}\n    reply: ${replies.at(-1)}` : ''}`)
  }

  const passed = results.filter((r) => r.pass).length
  const score = passed / results.length
  console.log(`\nScore: ${passed}/${results.length} (${(score * 100).toFixed(1)}%)`)
  console.log(`Tokens: ${inputTokens} in (${cacheRead} from cache), ${outputTokens} out`)

  const outDir = path.join(here, '..', 'evals', 'results')
  mkdirSync(outDir, { recursive: true })
  const file = path.join(outDir, `${new Date().toISOString().replace(/[:.]/g, '-')}.json`)
  writeFileSync(file, JSON.stringify({ model: config.BEDROCK_MODEL_ID, score, inputTokens, outputTokens, cacheRead, results }, null, 2))
  console.log(`Report: ${path.relative(process.cwd(), file)}`)
  if (score < minScore) process.exit(1)
}

run().catch((error) => {
  console.error(error)
  process.exit(1)
})
