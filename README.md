# Kiosk v2

A restaurant ordering system built twice, in one monorepo, to compare two real architectures:

| Track | App | Stack | Local URL |
|---|---|---|---|
| **Conventional** | `apps/conventional` | Next.js route handlers, Drizzle, PostgreSQL | `http://localhost:3005` |
| **Serverless** | `apps/web` + `backend/` | Next.js, FastAPI on Lambda, DynamoDB, EventBridge/AgentCore target | `http://localhost:3000` + API `:8000` |

Both tracks implement the same product and return the same wire contracts from `@kiosk/contracts`.
The UI is shared, so a flow added once works in both apps.

> Jollibee branding and menu imagery are kept at the owner's request for a private demo. This project
> is not affiliated with or endorsed by Jollibee Foods Corporation.

---

## Contents

1. [What exists today](#what-exists-today)
2. [Screenshots](#screenshots)
3. [Surfaces](#surfaces)
4. [Feature guide](#feature-guide)
5. [Architecture](#architecture)
6. [Repository layout](#repository-layout)
7. [Quick start: conventional track](#quick-start-conventional-track)
8. [Quick start: serverless track](#quick-start-serverless-track)
9. [Environment variables](#environment-variables)
10. [Order lifecycle and money rules](#order-lifecycle-and-money-rules)
11. [API reference](#api-reference)
12. [Authentication and roles](#authentication-and-roles)
13. [Real-time](#real-time)
14. [Agent and voice](#agent-and-voice)
15. [Evals](#evals)
16. [Offline POS](#offline-pos)
17. [Testing and quality gates](#testing-and-quality-gates)
18. [Deployment notes](#deployment-notes)
19. [Troubleshooting](#troubleshooting)
20. [Known limitations and roadmap](#known-limitations-and-roadmap)
21. [Documentation index](#documentation-index)

---

## What exists today

The complete counter-ordering loop works locally in both tracks:

- server-owned menu, carts, pricing, VAT and order lifecycle
- kiosk, phone, POS, kitchen display, public board, order status, digital/print receipt
- cash, GCash, Maya, split tender, change, QR Ph demo flow
- senior/PWD discount with BIR-style VAT handling
- manager refunds, voids, menu administration, reports, shifts, audit and staff accounts
- Taglish text agent with confirm-before-checkout and chat UI
- browser voice input/output behind the same `VoiceApi` seam
- offline POS queue with optimistic actions, replay and conflict review
- local SSE real-time for POS, kitchen and board
- deterministic text and voice eval suites with CI gates
- nine Playwright flows covering every surface


---

## Screenshots

Captured from the conventional track; the serverless app renders the same shared UI.

| | | |
|---|---|---|
| ![Kiosk](screenshots/kiosk.png)<br>**Kiosk** | ![POS](screenshots/pos.png)<br>**POS** | ![Kitchen](screenshots/kitchen.png)<br>**Kitchen display** |
| ![Board](screenshots/board.png)<br>**Public board** | ![Chat](screenshots/chat.png)<br>**Taglish agent** | ![Admin](screenshots/admin.png)<br>**Admin menu** |
| ![Reports](screenshots/reports.png)<br>**Daily report** | ![Shifts](screenshots/shifts.png)<br>**Shifts / X-Z** | ![Login](screenshots/login.png)<br>**Staff sign-in** |

Not production-complete yet: promo/discount rules, combos, ESC/POS, Cognito, AppSync Events,
AgentCore/Bedrock, Transcribe/Polly, live PayMongo/SMS and the full AWS deployment are still open.
See [Known limitations](#known-limitations-and-roadmap).

---

## Surfaces

| Surface | Path | Who uses it | What it does |
|---|---|---|---|
| Kiosk | `/kiosk` | Customer | Browse menu, customize, place order |
| Phone | `/order?table=12` | Customer | Same flow with table context and SMS opt-in |
| POS | `/pos` | Cashier / manager | Queue, payments, discounts, QR, receipt, offline queue |
| Kitchen | `/kitchen` | Kitchen | Station queue, bump to ready |
| Board | `/board` | Customer | Preparing / ready numbers, public and read-only |
| Status | `/status?order=…&token=…` | Customer | Progress, payment prompt, receipt, SMS notice |
| Chat | `/chat` | Customer | Taglish text/voice ordering agent |
| Admin | `/admin` | Manager | Menu, modifiers, schedules, create/archive |
| Reports | `/admin/reports` | Manager | Daily sales, payments, items, CSV |
| Shifts | `/admin/shifts` | Manager | Open float, X reading, close with variance, Z reading |
| Audit | `/admin/audit` | Manager | Order transition log by day |
| Staff | `/admin/staff` | Manager | Create accounts, change roles, reset passwords |
| Login | `/login` | Staff | Signed cookie sign-in |

---

## Feature guide

### Menu and cart

- Menu is server-owned; the browser never sends prices.
- Prices are integer centavos (`8500` = ₱85.00).
- Cart sessions expire after 2 hours by default.
- Identical item + options + notes lines merge.
- Required option groups apply their default when no option is supplied.
- Item availability has three layers: manual `available`, optional day/time schedule, and archive.
- Admin-created items can be edited, archived, and attached to existing modifier groups.
- Modifier groups are editable: name, required, min/max, default option, options and price deltas.
- Category editing, combos, draft/publish and image upload are not built yet.

### Ordering and payments

- `POST /orders` requires an `Idempotency-Key`; duplicate submissions return the same order.
- Order numbers are per branch, per business day (Asia/Manila).
- Payments are tender-based: cash with tendered/change, GCash/Maya/other, split across tenders.
- Payment must cover the total exactly; e-wallet tenders cannot overpay.
- QR Ph is a fake provider locally: create intent, then simulate payment.
- Manager can refund or void; cancellation requires a reason.

### Tax and discounts

- VAT is 12%, inclusive. VATable sale, VAT amount and exempt sale are stored per order.
- Senior/PWD discount removes VAT on eligible lines, applies 20% off the net, and records ID/name,
  covers and diner count.
- Discount eligibility is per item (`discountEligible`); kids' meals and alcohol-like items are excluded
  by the catalog enrichment rule.
- Only statutory senior/PWD discounts exist. Configurable promo codes are still open.

### Manager tools

- Daily report: orders, cancelled, gross, discounts, VAT, net, refunds, payment mix, item totals, CSV.
- Shifts: one open shift per branch; opening float, X reading, counted cash, expected cash, variance,
  closed Z reading.
- Audit: branch/day feed of order events with actor and from/to status.
- Staff: local accounts with roles `cashier`, `kitchen`, `manager`; password reset and role changes.
- Menu: create, edit, archive, attach modifier groups, edit modifier contents, schedule availability.

### Customer extras

- SMS opt-in on phone orders; the fake provider records the ready message on the order.
- Digital receipt in the browser and an 80 mm print stylesheet.
- Order status page uses an order token, not a staff session.
- Public board shows preparing and ready numbers.

---

## Architecture

```mermaid
flowchart LR
  subgraph Shared UI
    K[kiosk] --- P[phone] --- POS[POS] --- KDS[kitchen] --- B[board] --- A[admin]
    CH[chat] --- ST[status]
  end
  Shared UI --> C[@kiosk/contracts]

  subgraph Conventional
    C --> N[Next.js route handlers]
    N --> D[Drizzle]
    D --> PG[(PostgreSQL)]
  end

  subgraph Serverless
    C --> F[FastAPI / Mangum]
    F --> DDB[(DynamoDB single table)]
    F --> SSE[local SSE / AppSync target]
  end
```

**Design rules**

1. The browser never decides money; pricing, discounts, VAT and totals are recomputed server-side.
2. Every record is branch-scoped. The demo branch is `demo`.
3. The agent uses the same cart/order services; it cannot bypass the state machine or pricing.
4. Both backends return the contracts in `packages/contracts`; shared UI has no backend branches.

### Conventional track

- Next.js App Router route handlers under `apps/conventional/app/api`.
- Drizzle schema in `apps/conventional/lib/db/schema.ts`; migrations in `apps/conventional/drizzle`.
- PostgreSQL is a normal local server (`kiosk` database), not an in-memory mock.
- SSE uses PostgreSQL `LISTEN/NOTIFY` on channel `kiosk_events`.
- Auth is a signed HMAC cookie checked by route handlers.

### Serverless track

- FastAPI app in `backend/src/kiosk`, deployed behind API Gateway/Lambda with Mangum.
- One DynamoDB table with GSIs for status, day, session and order number lookups.
- Local DynamoDB is Moto (`moto_server`) on port 8001; no Docker or Java needed.
- Order events are published to an in-process bus and streamed at `/v1/events` locally. Production uses
  AppSync Events (not built yet).
- CDK app in `infra/` is a partial scaffold; the full AWS stack is deferred.

---

## Repository layout

```
apps/
  conventional/        Next.js + Drizzle + PostgreSQL track
  web/                 Next.js shell for the Python API track
backend/               FastAPI domain, adapters, tests, local seed
packages/
  admin/               menu + modifier admin UI
  agent/               chat UI
  audit/               audit table UI
  auth/                login UI
  board/               public board UI
  contracts/           shared wire types
  kiosk/               kiosk/phone UI
  pos/                 POS and kitchen UI, offline queue
  realtime/            SSE client interface
  receipt/             receipt and print button
  reports/             daily report UI + CSV
  shifts/              X/Z UI
  staff/               staff directory UI
  status/              order status + receipt UI
  ui/                  design primitives
  voice/               browser STT/TTS adapter
e2e/                   Playwright flows
evals/                 text and voice datasets, runners, results
infra/                 CDK scaffold
docs/                  architecture, audit, runbooks, learn notes, ADR template
backend/data/menu.json 105-item recovered menu snapshot
```

---

## Quick start: conventional track

Prerequisites: Node 22+, pnpm 10, PostgreSQL running locally.

```bash
# One-time
createdb kiosk 2>/dev/null || true
pnpm install
pnpm --filter conventional db:migrate
pnpm --filter conventional db:seed

# Run
pnpm --filter conventional dev     # http://localhost:3005
```

Equivalent Make targets:

```bash
make conventional-setup
make conventional
```

Demo accounts created by the seed:

| Email | Password | Role |
|---|---|---|
| `manager@kubo.test` | `manager123` | manager |
| `cashier@kubo.test` | `cashier123` | cashier |

The seed also loads all menu data and is safe to re-run. It clears carts before reseeding so local FK
references do not block it.

`DATABASE_URL` defaults to `postgres://localhost:5432/kiosk`.

### Conventional demo path

1. Open `/kiosk`, add an item, place an order.
2. Open `/pos`, record payment, open the receipt.
3. Kitchen `/kitchen` bumps it to ready; board `/board` updates.
4. Open `/status?order=…&token=…` from the confirmation link.
5. Manager: `/admin`, `/admin/reports`, `/admin/shifts`, `/admin/audit`, `/admin/staff`.
6. `/login` → manager account → cookie session.

---

## Quick start: serverless track

Prerequisites: Node 22+, pnpm 10, Python 3.12+, `uv`. No Docker or Java.

```bash
make setup     # pnpm install + uv sync
make dev       # Moto :8001, seeded API :8000, web :3000
```

Or run pieces separately:

```bash
make dynamodb  # moto_server :8001
make seed      # create the DynamoDB table + demo menu
make api       # FastAPI :8000 with reload
make web       # Next.js web shell
```

Local env is injected by `scripts/dev.sh` and the Makefile: `APP_ENV=local`, fake AWS credentials,
`AWS_ENDPOINT_URL_DYNAMODB=http://localhost:8001`, table `kiosk-local`, branch `demo`.

The API uses the same local staff accounts, seeded lazily in local/test mode. API docs:
`http://localhost:8000/docs`.

### Serverless demo path

1. `make dev`.
2. Open `http://localhost:3000`, then use the same paths as the conventional track.
3. The web app talks to `NEXT_PUBLIC_API_BASE_URL` (`http://localhost:8000` by default).

If port 3000 is busy, Next chooses another port or run explicitly:

```bash
cd apps/web && NEXT_PUBLIC_API_BASE_URL=http://localhost:8000 pnpm exec next dev -p 3006
```

---

## Environment variables

Copy `.env.example` to `.env` for local use. Never commit `.env`.

| Variable | Default | Used by | Purpose |
|---|---|---|---|
| `APP_ENV` | `local` | API | `local`, `test`, `dev`, `prod`; enables fakes and local seeding |
| `AWS_REGION` | `ap-southeast-1` | API/infra | Region and business region |
| `AWS_ENDPOINT_URL_DYNAMODB` | unset | API | Moto endpoint locally |
| `KIOSK_TABLE_NAME` | `kiosk-local` | API | DynamoDB table name |
| `BRANCH_ID` | `demo` | API/UI | Branch scope |
| `MENU_DATA_PATH` | `backend/data/menu.json` | API | Seed/catalog source |
| `LOG_LEVEL` | `INFO` | API | Logging |
| `BUSINESS_TIMEZONE` | `Asia/Manila` | API | Business date and schedules |
| `DATABASE_URL` | `postgres://localhost:5432/kiosk` | Conventional | PostgreSQL connection |
| `ORDER_TOKEN_SECRET` | dev value | Conventional | `ORDER_TOKEN_SECRET` for status links |
| `AUTH_SECRET` | dev value | Both | HMAC key for staff session tokens |
| `AUTH_REQUIRED` | `false` | Both | `true` rejects header-only actor roles for manager paths |
| `NEXT_PUBLIC_API_BASE_URL` | `http://localhost:8000` | Web | Python API base for the serverless web app |
| `NEXT_PUBLIC_APP_ENV` | `local` | Web | Public environment marker |
| `PAYMONGO_*` | empty | API | Live QR target, unused locally |
| `SEMAPHORE_*` | empty | API | Live SMS target, unused locally |
| `GOOGLE_TTS_API_KEY` | empty | target | Production voice target, unused locally |

`backend/src/kiosk/config.py` is the source of truth for API settings.

---

## Order lifecycle and money rules

### Statuses

```
placed → preparing → ready → served → completed
   └────────────── cancelled ──────────────┘
```

Payment status: `unpaid → paid → refunded` or `voided`.

### Transition rules

| Event | Allowed from | Roles | Notes |
|---|---|---|---|
| `start_preparing` | placed | cashier, kitchen, manager | order must be paid unless `payLaterAllowed` |
| `mark_ready` | preparing | kitchen, manager | |
| `mark_served` | ready | cashier, manager | |
| `complete` | served | cashier, manager, system | |
| `cancel` | placed/preparing/ready | cashier, manager | reason required |
| `pay` | any active | cashier, manager, system | records payment |
| `refund` | paid | manager, system | |
| `void` | unpaid/paid | manager | |

Every transition uses `expectedVersion` optimistic concurrency. A stale version returns `409`.
Every transition writes an audit entry.

### Pricing

`PriceBreakdown` carries currency, subtotal, vatable sale, exempt sale, zero-rated sale, VAT, discount,
total and priced lines. All values are centavos.

- Standard: VAT is extracted from the VAT-inclusive subtotal.
- Senior/PWD: eligible lines lose VAT, then receive 20% off the net; exempt sale and discount are recorded.
- Totals are always recomputed from menu + cart snapshots; the client cannot submit a price.
- Orders store the priced line snapshot so later menu edits do not rewrite history.

### Business date

Business date and scheduies use `Asia/Manila`. The day counter allocates order numbers per branch/day.
The daily report and audit are queried by business date.

---

## API reference

Both tracks expose the same resources. Conventional paths start with `/api`; serverless paths start
with `/v1`. Request/response bodies use camelCase in both.

| Resource | Conventional | Serverless |
|---|---|---|
| Health | `GET /api/health` | `GET /health` |
| Menu | `GET /api/menu` | `GET /v1/menu` |
| Menu item | `GET /api/menu/items/{id}` | `GET /v1/menu/items/{id}` |
| Create item | `POST /api/menu/items` | `POST /v1/menu/items` |
| Edit/archive item | `PATCH/DELETE /api/menu/items/{id}` | `PATCH/DELETE /v1/menu/items/{id}` |
| Edit modifier group | `PATCH /api/menu/option-groups/{id}` | `PATCH /v1/menu/option-groups/{id}` |
| Menu search | — | `GET /v1/menu/search?q=` |
| Create session | `POST /api/sessions` | `POST /v1/sessions` |
| Read cart | `GET /api/sessions/{id}/cart` | `GET /v1/sessions/{id}/cart` |
| Add line | `POST /api/sessions/{id}/cart/lines` | `POST /v1/sessions/{id}/cart/lines` |
| Edit line | `PATCH /api/sessions/{id}/cart/lines/{lineId}` | `PATCH /v1/sessions/{id}/cart/lines/{lineId}` |
| Remove line | `DELETE /api/sessions/{id}/cart/lines/{lineId}` | `DELETE /v1/sessions/{id}/cart/lines/{lineId}` |
| Clear cart | `DELETE /api/sessions/{id}/cart` | `DELETE /v1/sessions/{id}/cart` |
| Create order | `POST /api/orders` | `POST /v1/orders` |
| Staff queue | `GET /api/orders?status=…` | `GET /v1/orders?statuses=…` |
| Read order | `GET /api/orders/{id}?token=` | `GET /v1/orders/{id}?token=` |
| Transition | `POST /api/orders/{id}/transitions` | `POST /v1/orders/{id}/transitions` |
| Discount | `POST /api/orders/{id}/discount` | `POST /v1/orders/{id}/discount` |
| Payment | `POST /api/orders/{id}/payments` | `POST /v1/orders/{id}/payments` |
| QR create/simulate | `POST /api/orders/{id}/payments/qr[/simulate]` | `POST /v1/orders/{id}/payments/qr[/simulate]` |
| Board | `GET /api/board` | `GET /v1/board` |
| SSE | `GET /api/events` | `GET /v1/events` |
| Daily report | `GET /api/reports/daily` | `GET /v1/reports/daily` |
| Shift current | `GET /api/shifts` | `GET /v1/shifts/current` |
| Shift open/close | `POST /api/shifts`, `POST /api/shifts/close` | `POST /v1/shifts/open`, `POST /v1/shifts/close` |
| X/Z summary | `GET /api/shifts/current/summary`, `GET /api/shifts/{id}/summary` | same under `/v1` |
| Audit | `GET /api/audit` | `GET /v1/audit` |
| Login/me/logout | `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout` | same under `/v1` |
| Staff | `GET/POST /api/staff`, `PATCH /api/staff/{email}` | same under `/v1` |
| Agent chat | `POST /api/agent/chat` | `POST /v1/agent/chat` |

### Common headers

| Header | Purpose |
|---|---|
| `X-Actor-Role` | Dev/demo actor role: `cashier`, `kitchen`, `manager` |
| `X-Actor-Id` | Actor id written to audit entries |
| `Idempotency-Key` | Required on order creation |
| `Cookie: kiosk_staff` | Signed staff session; overrides the actor header |

Manager-only paths reject non-managers. With `AUTH_REQUIRED=true`, header-only requests are rejected
and a signed session is required.

### Example: place an order

```bash
SID=$(curl -s -X POST http://localhost:8000/v1/sessions | jq -r .sessionId)
curl -s -X POST "http://localhost:8000/v1/sessions/$SID/cart/lines" \
  -H 'Content-Type: application/json' \
  -d '{"itemId":"yumburger","quantity":2}'
curl -s -X POST http://localhost:8000/v1/orders \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: demo-1' \
  -d "{\"sessionId\":\"$SID\",\"orderType\":\"dine-in\"}"
```

---

## Authentication and roles

Local auth is a signed HMAC cookie (`kiosk_staff`, HttpOnly, SameSite=Lax, 12 hours). Passwords use
`scrypt`; the hash never leaves the server.

- Seed manager: `manager@kubo.test / manager123`
- Seed cashier: `cashier@kubo.test / cashier123`
- New staff accounts can be created at `/admin/staff`.

For local demo tooling, `AUTH_REQUIRED=false` keeps the legacy `X-Actor-Role` header working. In a
deployed environment set `AUTH_REQUIRED=true`; manager routes then require the cookie and ignore the
header.

The serverless API maps the cookie to actor headers in middleware, so the existing role checks work
unchanged. Conventional routes resolve the cookie first and fall back to the header only when allowed.

Cognito and hosted UI are the production target; not built.

---

## Real-time

- Conventional: order changes publish `pg_notify('kiosk_events', …)`; SSE at `/api/events` subscribes
  with `LISTEN`, filters by branch.
- Serverless: an in-process event bus feeds `/v1/events`; only one API process sees its own events.
- POS, kitchen and board subscribe through `@kiosk/realtime` and refresh on each event.
- Polling remains a fallback when no stream is supplied.

Production AWS needs AppSync Events. The serverless stream is a local demo, not a multi-instance
fan-out.

---

## Agent and voice

### Text agent

- `POST /agent/chat` takes `{sessionId, message, confirm?, orderId?}`.
- Taglish preprocessing handles number words (`dalawang` → 2), aliases (`spag`, `yum`), notes
  (`walang sibuyas` → `no onions`) and fillers.
- Ambiguous item names return clarification options instead of guessing.
- Off-menu items return popular suggestions.
- Checkout requires an explicit confirm turn; the order source is `agent`.
- The agent currently uses default modifiers only and has no long-term memory.

The production target is a Strands/Claude agent on AgentCore Runtime with Gateway/MCP tools and Memory;
the local deterministic planner is the credential-free stand-in.

### Voice

`@kiosk/voice` wraps browser SpeechRecognition/speechSynthesis. `/chat` has a Speak button and a
"Speak replies aloud" toggle; the text box is the fallback. Production targets are Transcribe
streaming `tl-PH` and Polly/Google TTS.

---

## Evals

### Text evals

```bash
cd backend
uv run python ../evals/run_text_evals.py
```

- 60 cases in `evals/text/cases.jsonl`
- metrics: cart exact match, clarification recall/precision, task success
- gates: 90% on each; writes `evals/results/latest.json`

Current local baseline: cart 100%, clarification recall 100%, precision 100%, task success 96.7%
(the two intentional off-menu cases count as failures).

### Voice evals

```bash
cd backend
uv run python ../evals/run_voice_evals.py
```

- 14 simulated ASR cases in `evals/voice/manifest.jsonl`
- metrics: mean WER, cart match, clarification recall
- writes `evals/results/voice-latest.json`

Current simulated baseline: WER 13.7%, cart match 100%, clarification recall 100%.

These are deterministic local baselines, not live-model or recorded-audio results.

---

## Offline POS

The shared POS keeps a `localStorage` queue when the API is unreachable.

- Transitions and payments apply optimistically.
- A banner shows offline state and queued count.
- `online` or **Retry now** replays actions in order.
- Actions that conflict with a newer server version are listed for staff review instead of retrying
  silently.
- Multiple queued actions on the same order use the same base version and can conflict; the UI surfaces
  it rather than hiding it.

---

## Testing and quality gates

| Gate | Command | Current |
|---|---|---|
| Backend lint | `cd backend && uv run ruff check .` | clean, complexity ≤ 5 |
| Backend types | `cd backend && uv run mypy src` | clean |
| Backend function length | `cd backend && uv run python scripts/check_function_length.py src` | clean, ≤ 100 lines |
| Backend tests | `cd backend && uv run pytest` | 134 tests, 94.25% |
| Conventional | `pnpm --filter conventional lint typecheck test coverage` | green |
| Web | `pnpm --filter web lint typecheck test coverage` | green |
| Builds | `pnpm --filter conventional build`, `pnpm --filter web build` | green |
| E2E | `pnpm exec playwright test` | 9 flows |
| Evals | text + voice runners | gates pass |
| Infra synth | `pnpm --filter infra synth` | green |

### Playwright coverage

`e2e/smoke.spec.ts` covers:

1. kiosk order + queue number
2. POS → kitchen → board transition
3. staff sign-in
4. manager reports/shifts/audit
5. phone order → status page
6. chat order → confirm → status
7. POS cash payment → receipt
8. admin create/archive menu item
9. staff create → role change → password reset → sign in

Run:

```bash
pnpm --filter conventional db:migrate
pnpm --filter conventional db:seed
pnpm exec playwright install chromium
pnpm exec playwright test
```

The config starts the conventional app automatically and reuses an existing server locally.

CI runs six jobs: backend, conventional, web, infra, evals and E2E against a PostgreSQL service.

---

## Deployment notes

No live deployment is configured yet. The intended split:

- **Conventional:** Vercel project rooted at `apps/conventional`; set `DATABASE_URL`, `ORDER_TOKEN_SECRET`,
  `AUTH_SECRET`, `AUTH_REQUIRED=true`; run migrations before traffic.
- **Serverless:** Amplify Hosting for `apps/web`; API Gateway + Lambda for `backend`;
  DynamoDB/EventBridge/AppSync from CDK; Cognito for staff; AgentCore for the agent.
- The old Vercel project still points at the repository root and fails; see
  [`docs/runbooks/vercel.md`](./docs/runbooks/vercel.md).
- Real PayMongo, Semaphore/AWS SMS, Transcribe, Polly and Bedrock need credentials and adapters.

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| Port 8000/8001/3000 in use | Stop the old process or use another port |
| API 404 for menu | Run `make seed` |
| API code changes not applied | `make api` uses reload; restart if it was started without it |
| `uv: command not found` | Install uv, then `make setup` |
| Next build fails on `.next/types` | `rm -rf apps/<app>/.next`; stop `next dev` before `next build` |
| Conventional seed FK error | Re-run `db:seed` (it now clears carts first) |
| Schema changed, app errors | `pnpm --filter conventional db:generate && db:migrate` |
| Manager actions 403 | Sign in at `/login`, or keep `AUTH_REQUIRED=false` locally |
| Playwright browser missing | `pnpm exec playwright install chromium` |
| E2E cannot find staff | Run `db:seed` before `playwright test` |
| Serverless stream misses updates | One process only locally; restart API after code changes |

---

## Known limitations and roadmap

### Not built

- configurable promo/discount rules
- admin-defined combos/bundles
- category create/reorder, menu draft/publish/rollback, image upload
- multi-branch operation (UI is hardcoded to `demo`)
- table map and QR generation
- add items after placement, partial refunds
- thermal ESC/POS bridge; browser print only
- branch opening hours/holidays (item schedules exist)
- agent modifier selection, corrections such as "make it two", memory and payment
- real Transcribe/Polly, recorded-audio WER, live-model text eval baseline
- Cognito, AppSync Events, AgentCore/Gateway/MCP/Memory
- live PayMongo and Semaphore
- full CDK/Amplify deployment, CloudWatch dashboards/alarms/budgets
- load test, cost report, accessibility audit, backups/DR
- visual regression and serverless-track Playwright

### Known correctness caveats

- Shift expected cash subtracts all refund totals from cash even when the refund was digital.
- Scheduled items still render on the kiosk menu; only add-to-cart is blocked.
- Admin-created items start at `station=counter` with empty aliases until enrichment.
- `AUTH_REQUIRED` defaults to `false` locally; the header path is for demo tooling only.
- The serverless SSE bus is single-process.
- Offline replay can conflict when several actions target the same order.

### Suggested order

1. Promo/discount rules (needs order pricing persistence)
2. Combos + category/draft-publish admin
3. Agent modifiers/corrections/memory
4. ESC/POS + branch hours
5. Production adapters: Cognito, AppSync, AgentCore, live payments/SMS
6. Observability, load/cost, ADRs and demo video

---

## Documentation index

- [`PLAN.md`](./PLAN.md) — approved architecture, phases, acceptance criteria
- [`TODO.md`](./TODO.md) — live backlog with done/remaining
- [`docs/architecture.md`](./docs/architecture.md) — target AWS architecture and request flows
- [`docs/audit-v1.md`](./docs/audit-v1.md) — v1 audit and risks
- [`docs/runbooks/local.md`](./docs/runbooks/local.md) — local setup and troubleshooting
- [`docs/runbooks/vercel.md`](./docs/runbooks/vercel.md) — Vercel project root fix
- [`docs/learn/`](./docs/learn/README.md) — phase walkthroughs and quizzes (phase 0/1 drafted)
- [`docs/adr/`](./docs/adr/README.md) — ADR index (template only so far)
- `evals/results/` — committed text and voice eval results
