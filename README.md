# Kiosk v2 — two reference implementations

One product, two full-stack architectures, one monorepo.

| Track | App | Stack |
|---|---|---|
| **Conventional** | `apps/conventional` | Next.js on Vercel, route handlers, Drizzle, local PostgreSQL |
| **Serverless** | `apps/web` + `backend/` | Next.js on Amplify, Python Lambdas, DynamoDB, EventBridge, AgentCore |

Shared:
- `packages/contracts` — the wire types both backends return
- `packages/ui` — design system primitives
- `packages/kiosk` — the kiosk surface, wired to either API

## Status

The **six surfaces are live in both tracks**:

kiosk / phone → POS → kitchen display → board, plus a manager menu-availability screen.

Payments: counter cash, GCash/Maya, split tender, change, senior/PWD discount, QR Ph demo provider, manager refunds/voids, digital/print receipt. Phone orders can opt in to one SMS when ready; the fake provider records the message on the order.

Managers get a shared daily sales report at `/admin/reports` with payment and item breakdowns and CSV export, backed by `GET /v1/reports/daily` and `GET /api/reports/daily`.

POS, kitchen and the board subscribe to local SSE (`/api/events`, `/v1/events`) and refresh on every order event; production AWS replaces the serverless stream with AppSync Events.

Phone ordering is the same kiosk UI at `/order?table=12`. Admin currently toggles availability; full menu
editing, images and discounts come in phase 3.

The conventional track uses local PostgreSQL + Drizzle; the serverless track uses the Python API and
DynamoDB (Moto locally). Both return the same contracts and share the kiosk, POS, KDS and board UI.
Real-time is currently short polling (2–5 s); AppSync Events replaces it in the realtime phase.

- Plan: [`PLAN.md`](./PLAN.md)
- v1 audit: [`docs/audit-v1.md`](./docs/audit-v1.md)
- Architecture: [`docs/architecture.md`](./docs/architecture.md)
- Learn notes: [`docs/learn/`](./docs/learn/README.md)
- v1 baseline: tag `v1-openai`

## Run the conventional track

Prerequisites: Node 22+, pnpm 10, PostgreSQL running locally.

```bash
createdb kiosk 2>/dev/null || true
pnpm install
pnpm --filter conventional db:migrate
pnpm --filter conventional db:seed
pnpm --filter conventional dev        # http://localhost:3005
```

Production recipe: set `DATABASE_URL` to Neon/Vercel Postgres; the schema, migrations and route handlers
do not change. The local database is a normal PostgreSQL server, not a mock.

## Run the serverless track

Prerequisites: Node 22+, pnpm 10, Python 3.12+, `uv`. No Docker/Java needed (Moto emulator).

```bash
make setup
make dev        # Moto :8001, API :8000, web :3000 (or next free port)
```

Run the web app against the API with:

```bash
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000 pnpm --filter web dev
```

## Vercel

Create/point the Vercel project at **`apps/conventional`**. The old `jollibee` project still points at the
repository root from v1, so its preview check fails. See [`docs/runbooks/vercel.md`](./docs/runbooks/vercel.md).

## Quality gates

- Backend: Ruff (complexity ≤5), mypy strict, ≥90% coverage, ≤100-line functions
- Conventional: TypeScript strict, ESLint complexity/line limits, Vitest coverage ≥90%
- Shared/web: Vitest, Playwright (phase 2)
- CI: backend, web, conventional, infra

The conventional API layer has two temporary `eslint-disable` lines for complexity while the first slice
is being split; the domain package is fully gated. Track the tightening in the phase notes.

## Notes

- The **US$1/month** budget is an idle cap. Development is local; AWS is deployed only in measured demo
  windows until the cap is raised.
- Jollibee branding is kept at the owner's request. See the audit's trademark-risk note.

## Text agent and evals

Both tracks expose a chat surface at `/chat`. The local runtime is deterministic: a Taglish-aware
planner turns an utterance into cart tool calls (`search`, `add`, `remove`, `view`, `checkout`,
`status`) against the same server-owned cart, then asks for confirmation before checkout.

```bash
cd backend && uv run python ../evals/run_text_evals.py
```

The runner uses 60 cases in `evals/text/cases.jsonl` and writes `evals/results/latest.json`.
Current local baseline:

| Metric | Result |
|---|---|
| Cart exact match | 100% |
| Clarification recall | 100% |
| Clarification precision | 100% |
| Task success | 96.7% (the two intentional off-menu cases count as failures) |

Voice uses the browser's SpeechRecognition and speechSynthesis behind `@kiosk/voice`; the production
adapter swaps in Transcribe/Polly. Simulated ASR evals:

```bash
cd backend && uv run python ../evals/run_voice_evals.py
```

| Metric | Result |
|---|---|
| Mean WER (simulated) | 13.7% |
| Cart exact match | 100% |
| Clarification recall | 100% |

AgentCore/Bedrock production wiring, Transcribe/Polly, and the v1 live-model baseline are blocked on
AWS credentials.

## Offline POS

The shared POS keeps a localStorage queue when the API is unreachable. Transitions and payments apply
optimistically, the banner shows the queued count, and `online` (or the retry button) replays them in
order. Replayed actions that conflict with a newer server version are listed for staff review instead
of being retried silently.

## Shifts and X/Z readings

Managers open a shift with an opening float at `/admin/shifts`, see the X reading (orders, gross, cash,
digital) while it is open, and close it with a counted-cash variance. Closed shifts keep a Z reading.
Conventional uses a `shifts` table; serverless uses `BRANCH#<id>#SHIFT` items with a conditional
`CURRENT` row so two opens cannot race.

## Modifier groups

Admins attach existing modifier groups per item in the item editor, and edit group contents at
`/admin` under **Modifier groups**: name, required/min/max, default option, options and price deltas.
Conventional uses the `option_groups`/`options` tables; serverless updates the embedded group row.

## Staff sign-in and roles

`/login` signs staff in with a signed HttpOnly cookie. Local seed accounts:

| Email | Password | Role |
|---|---|---|
| manager@kubo.test | manager123 | manager |
| cashier@kubo.test | cashier123 | cashier |

Set `AUTH_REQUIRED=true` to reject the legacy `X-Actor-Role` header and require a signed session for
manager endpoints. Local default is `false` so demo scripts and Playwright keep working. Cognito
replaces the adapter on AWS.

## Audit log

`/admin/audit` lists order transitions for one business day with order number, actor and
from/to status. Conventional reads `order_events`; serverless reads the branch/day audit GSI feed.

## Availability schedules

Items can be limited to days and a time window in the item editor. The server enforces the window on
add-to-cart in Asia/Manila, including overnight windows such as 22:00–02:00; empty days mean always
available.

## Staff management

`/admin/staff` lists accounts, creates logins with a temporary password, changes roles, and resets
passwords. Manager-only on both tracks. Accounts are local `staff_users`/DynamoDB staff items; Cognito
replaces the adapter on AWS.
