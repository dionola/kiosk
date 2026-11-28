# CLAUDE.md

Guidance for Claude Code (and humans) working in this repository.

## What this is

An AI-assisted self-service food ordering kiosk (Jollibee menu, Philippines) built as a
serverless, pay-per-use AWS application. Customers order by tapping the menu or by
chatting/speaking in English, Tagalog or Taglish to an ordering agent.

- **Web**: Next.js 15 (App Router) on **AWS Amplify Hosting** (`apps/web`)
- **Domain + AI**: TypeScript package shared by every runtime (`packages/core`)
- **Model**: Claude Haiku 5.5 on **Amazon Bedrock**, called through the **Converse API**
- **Tools**: served by **Amazon Bedrock AgentCore Gateway** (MCP, IAM auth) → Lambda (`services/tools`)
- **Data**: one on-demand **DynamoDB** table; **Amazon Transcribe** for voice
- **Infra**: **AWS CDK** (`infra`), region `ap-southeast-1`

## Repository map

```
apps/web/            Next.js kiosk UI + API routes (thin HTTP adapters over core services)
  app/api/*          Route handlers: menu, cart, cart/lines, orders, ai/chat, ai/transcribe, health
  lib/server/        Container singleton + HTTP helpers (errors → status codes, session header)
  lib/client/        Browser API client, session id, PCM audio conversion, cart hook
  e2e/               Playwright tests (prod build, in-memory store, AI off)
packages/core/       Domain model, services, AI agent, AWS adapters
  data/              menu.source.json (scraped input) → menu.json (generated, committed)
  src/menu/          Menu schema, normalizer, Catalog (indexed read model)
  src/cart/          Pure cart rules (operations.ts) + CartService (optimistic concurrency)
  src/orders/        OrderService (server-side pricing, idempotent placement)
  src/ai/            Tool registry, agent loop, Bedrock Converse client, tool executors
  src/adapters/      In-memory and DynamoDB repositories
  src/voice/         Amazon Transcribe Streaming
  evals/cases.json   Golden conversations for the agent (run with `pnpm eval`)
services/tools/      Lambda handler for the AgentCore Gateway target
infra/               CDK app (KioskStack) + assertion tests + Lambda bundle smoke test
docs/                Architecture, deployment, development, cost, ADRs, roadmap
```

## Commands

```bash
pnpm install          # Node 22, pnpm 10 (corepack)
pnpm dev              # http://localhost:3000, in-memory store, no AWS needed for tap-to-order
pnpm check            # typecheck + lint + all unit/integration tests (run before committing)
pnpm test             # tests in every package
pnpm build            # production build of the web app
pnpm e2e              # Playwright (run `pnpm build` first)
pnpm synth            # CDK synth (set CDK_DEFAULT_ACCOUNT); then `pnpm --filter @kiosk/infra smoke`
pnpm menu:build       # regenerate packages/core/data/menu.json from menu.source.json
pnpm eval             # agent evals against real Bedrock (needs AWS credentials)
```

Run a single package's tests with `pnpm --filter @kiosk/core test` (or `@kiosk/web`, `@kiosk/tools`, `@kiosk/infra`).

## Architecture rules (do not break these)

1. **The server owns all state.** The cart, conversation history and orders live server-side,
   keyed by an opaque session id sent in the `x-kiosk-session` header. The browser sends
   *intents* (item id, quantity, option ids), never prices or whole carts.
2. **One cart service, two front doors.** UI taps (API routes) and AI tool calls both go
   through `CartService` / `cart/operations.ts`. Never add cart logic anywhere else.
3. **The model proposes, code decides.** AI tools take ids, are validated with zod, and every
   rule (availability, required options, limits, prices) is enforced in the domain layer.
   Tool failures go back to the model as structured errors so it can ask the customer.
4. **Money is integer centavos** (`Centavos`). Format only at the edge with `formatPeso`.
5. **Tools are defined once** in `packages/core/src/ai/tools.ts`. The same registry generates
   the Converse `toolSpec`s, the AgentCore Gateway target schema (in CDK), and the Lambda
   dispatcher. The model never sees `sessionId`; the executor injects it.
6. **The menu is versioned data**, not database rows. Change `menu.source.json` or the
   normalizer, then `pnpm menu:build`. A test fails if `menu.json` drifts from its source.
7. **Pay-per-use only.** No resources with a fixed monthly fee (WAF, NAT, RDS, Secrets
   Manager, dashboards, Cognito M2M...). `infra/test` enforces this list.
8. **No secrets anywhere.** AWS access is via IAM roles (Amplify compute role, Lambda role,
   Gateway role). Don't add API keys or `.env` secrets.

## Conventions

- TypeScript strict, ESM. Validate every external input with zod at the boundary.
- Business failures throw `DomainError(code, message, details)`; `apps/web/lib/server/http.ts`
  maps codes to HTTP status. Add new codes to `DomainErrorCode`.
- Services depend on ports (`packages/core/src/ports.ts`); add new storage via an adapter in
  both `adapters/memory.ts` and `adapters/dynamodb.ts`.
- `@kiosk/core` (index) is browser-safe; AWS SDKs and the bundled menu are only exported from
  `@kiosk/core/server`. Don't import `server` from client components.
- Configuration comes only from `packages/core/src/config.ts` (`readConfig`). Amplify reserves
  the `AWS_` prefix, so the region override is `KIOSK_REGION`.
- Keep comments for *why*, not *what*.

## Testing expectations

- Every behaviour change needs a test at the lowest level that proves it: pure rules in
  `packages/core/test`, HTTP contracts in `apps/web/test/api.test.ts`, user flows in `apps/web/e2e`,
  infrastructure invariants in `infra/test`.
- The agent loop is tested with a scripted `ModelClient`; never call Bedrock from unit tests.
- Changes to the system prompt, tool descriptions or model id must be checked with `pnpm eval`
  (real Bedrock) and the score recorded in the PR. `evals.test.ts` keeps the cases valid.

## Adding a tool

1. Add a `defineTool({...})` entry to `kioskTools` in `packages/core/src/ai/tools.ts` that calls a
   domain service (put new rules in the domain layer, not in the tool).
2. Add tests in `packages/core/test/tools.test.ts` (and an eval case if it changes conversations).
3. `pnpm synth`: the Gateway target schema updates automatically; `infra/test` checks it lists every tool.

## Gotchas

- `infra` and `packages/*` are `"type": "module"`; the Lambda is bundled as CJS with the AWS SDK
  included (`externalModules: []`) so the artifact is pinned and testable (`pnpm --filter @kiosk/infra smoke`).
- AgentCore Gateway invokes the Lambda with the tool name in
  `context.clientContext.custom.bedrockAgentCoreToolName` as `<target>___<tool>`.
- `server-only` is stubbed in the web vitest config; route tests swap the container with `setContainer`.
- Bedrock Haiku 5.5 rejects non-default sampling params (`temperature`); don't add them.
- Amplify SSR only sees env vars written to `.env.production` at build time (see `amplify.yml`).
