# Development

## Setup

```bash
corepack enable          # pnpm 10 from package.json#packageManager
pnpm install
pnpm dev                 # http://localhost:3000
```

With no environment variables, the app runs **fully locally**: in-memory storage, in-process tools,
and Bedrock for the AI assistant (if your default AWS credentials can call it). Useful overrides
in `apps/web/.env.local` (see `.env.example`):

| Goal | Variables |
|---|---|
| UI work without AWS | `KIOSK_AI=disabled`, `KIOSK_VOICE=disabled` |
| Use the deployed table and Gateway | `KIOSK_STORE=dynamodb`, `KIOSK_TABLE_NAME`, `KIOSK_TOOL_EXECUTOR=gateway`, `KIOSK_GATEWAY_URL` |
| Try another model | `BEDROCK_MODEL_ID=...` |

`GET /api/health` shows which adapters are active.

## Tests

| Layer | Where | Command |
|---|---|---|
| Domain rules, agent loop, adapters, menu data, eval-case validity | `packages/core/test` | `pnpm --filter @kiosk/core test` |
| Gateway Lambda handler | `services/tools/test` | `pnpm --filter @kiosk/tools test` |
| HTTP contracts (route handlers with an in-memory container and a scripted model) | `apps/web/test` | `pnpm --filter @kiosk/web test` |
| User flows in a real browser (prod build) | `apps/web/e2e` | `pnpm build && pnpm e2e` |
| CDK invariants (IAM scoping, no fixed-cost resources, tool schema) | `infra/test` | `pnpm --filter @kiosk/infra test` |
| The deployable Lambda bundle actually runs | `infra/scripts/smoke-lambda.cjs` | `pnpm synth && pnpm --filter @kiosk/infra smoke` |

`pnpm check` runs typecheck + lint + every unit/integration suite. CI also runs build, e2e, synth and smoke.

The agent loop is always tested with a scripted `ModelClient` (see `packages/core/test/agent.test.ts`),
so tests are deterministic and free.

## Evals (real model)

`packages/core/evals/cases.json` has 30 conversations in English, Tagalog and Taglish. Each case is
graded on the **resulting cart** (and on whether the agent asks a question where it should), not on wording.

```bash
AWS_PROFILE=... pnpm eval                       # all cases
pnpm eval -- --only taglish-split-lines         # one case
pnpm eval -- --min-score 0.9                    # fail below 90%
BEDROCK_MODEL_ID=<other model> pnpm eval        # compare models
```

Reports are written to `packages/core/evals/results/` (git-ignored). Run the evals for any change to
the prompt, tool descriptions or model, and put the score in the PR.

## Common changes

**Menu or prices**: edit `packages/core/data/menu.source.json` (or `src/menu/normalize.ts`), then
`pnpm menu:build`. `menu.test.ts` fails if `menu.json` is out of date or loses a rule
(per-group prices, required drinks, and so on).

**A new cart rule**: put it in `src/cart/operations.ts` with a test in `test/cart.test.ts`. It then applies
to taps and to AI tools automatically.

**A new AI tool**: see "Adding a tool" in [CLAUDE.md](../CLAUDE.md).

**A new API route**: keep it thin. Use `route()`, `requireSession()` and `parseBody()` from
`lib/server/http.ts`, call a service, and add a contract test to `apps/web/test/api.test.ts`.
