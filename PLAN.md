# Kiosk → AWS Serverless Enterprise Plan

> Status: **Draft for alignment** · Owner: Stephen Dionola · Last updated: 2026-11-28

## 1. Goal

Turn the AI ordering kiosk from a Vercel + Turso + OpenAI prototype into a **serverless, AWS-native, production-shaped application** that shows AWS skills end to end: infrastructure as code, Bedrock for generative AI, event-driven design, IAM-first security, observability, and CI/CD.

"Enterprise" here means a **basic** level of rigor that holds up when someone reads the code. It does not mean scale for its own sake:

- Everything is defined in code (no ClickOps), and the app deploys to separate `dev` and `prod` environments.
- No long-lived secrets: Bedrock, DynamoDB and the other services are reached through IAM roles.
- The server is the source of truth for prices, orders and state.
- Auth separates kiosk devices from staff and admins.
- Logs, metrics, traces and alarms are in place from day one.
- The whole stack scales to zero, so an idle portfolio deployment costs close to nothing.

### Non-goals (for now)
- Payments integration (keep the current "pay at counter" flow; a Stripe step can come later)
- Running a multi-region active/active setup
- Building a native mobile app
- Adding Kubernetes or containers. The design stays all serverless.

---

## 2. Current State (what we're migrating from)

| Concern | Today | Notes |
|---|---|---|
| Frontend | Next.js 15 (App Router), React 19, Tailwind | Good as is. Keep it. |
| Hosting | Vercel | |
| API | Next.js route handlers (`app/api/*`) | Menu, categories, cart, orders, AI chat, transcribe |
| Database | Turso/libSQL via Prisma (SQLite schema) | JSON stored as strings (`Cart.items`, `OrderItem.customizations`) |
| LLM | OpenAI chat completions + tool calling (`lib/openai.ts`) | Four tools: add, remove, update quantity, clear |
| Speech-to-text | OpenAI transcription (`app/api/ai/transcribe`) | English, Tagalog and Taglish |
| Auth | None | Carts are keyed by a client-generated `sessionId` |
| Tests | Vitest unit test for `lib/ai-cart.ts` | |

### Gaps to fix during the migration
1. **Client-trusted pricing.** `POST /api/orders` totals the prices the client sends. A modified request can order anything for ₱0.
2. **Customization prices are dropped** from the order total (`app/api/orders/route.ts`).
3. **No authN/authZ.** Anyone can read all orders with `GET /api/orders`.
4. **Order status never changes.** Nothing moves an order out of `pending`, and there is no kitchen or staff view.
5. **Language detection for the cart tally** is done by matching keywords in the reply (`isTagalog`).
6. **Every chat request loads the full menu from the DB** and rebuilds the prompt, so nothing is cached.

---

## 3. Target Architecture

```
                         ┌──────────────────────────────┐
  Kiosk (browser) ──────▶│ CloudFront + AWS WAF         │
  Staff / KDS (browser)  └──────┬───────────────┬───────┘
                                │               │
                     Next.js frontend      /api/*  (API Gateway HTTP API)
                     (Amplify Hosting       │   JWT authorizer (Cognito)
                      or OpenNext/Lambda)   ▼
                                     ┌──────────────┐
                                     │ Lambda (TS)  │  Powertools: logs/metrics/traces
                                     │  menu, cart, │
                                     │  orders, ai  │
                                     └──┬────┬────┬─┘
                     ┌──────────────────┘    │    └───────────────────┐
                     ▼                       ▼                        ▼
             DynamoDB (single table)   Amazon Bedrock           Amazon Transcribe
             menu · carts(TTL) ·       Claude via Converse/     (streaming, en-US +
             orders · sessions         Messages + tool use      Tagalog) – presigned
                     │                 + Guardrails             WebSocket from browser
                     │ Streams
                     ▼
               EventBridge bus ──▶ order.placed / order.status_changed
                     │
          ┌──────────┼─────────────────────┐
          ▼          ▼                     ▼
   Kitchen display   Analytics            Notifications
   (AppSync Events / (Firehose → S3 →     (SNS/SES – later)
    API GW WebSocket) Athena/QuickSight – later)

  S3 + CloudFront: menu images     SSM Parameter Store: config / model IDs
  CloudWatch dashboards + alarms   X-Ray traces   CDK (TypeScript) for everything
```

### Service choices and why

| Layer | Choice | Why / what it shows |
|---|---|---|
| **IaC** | **AWS CDK (TypeScript)** | Same language as the app. CDK is the AWS-native default and reads well in a portfolio. |
| **Frontend hosting** | **Amplify Hosting** (Next.js SSR support) *or* **OpenNext on Lambda + CloudFront via CDK** | Amplify is the least work. OpenNext keeps everything in CDK. → *Decision #1* |
| **API** | **API Gateway HTTP API + Lambda (Node 22, TS, esbuild)** | Moves the business logic out of Next.js into a real API layer that can be versioned and tested. |
| **Database** | **DynamoDB (on-demand), single-table** | Serverless, scales to zero, and native TTL for abandoned carts. Streams feed the event bus. |
| **LLM** | **Amazon Bedrock: Anthropic Claude** with tool use | Replaces OpenAI. Access is through IAM, so there is no API key to store. |
| **AI safety** | **Bedrock Guardrails** | Keeps the assistant on topic (food ordering only), filters PII and blocks prompt attacks. |
| **Speech-to-text** | **Amazon Transcribe Streaming** | Real-time captions while the customer speaks. Tagalog support must be checked; see *Risk R1*. |
| **Auth** | **Amazon Cognito**: a user pool for staff and admins, and a machine identity for kiosks | Kiosks get scoped, short-lived tokens; staff log in to the KDS and admin views. |
| **Events** | **DynamoDB Streams → EventBridge Pipes → EventBridge bus** | Decouples order placement from the kitchen, analytics and notifications. |
| **Real-time KDS** | **AppSync Events** (or API Gateway WebSocket) | Pushes new orders to a kitchen display screen. |
| **Edge security** | **CloudFront + AWS WAF** (managed rules + rate limiting) | Protects the AI endpoints from abuse and runaway cost. |
| **Assets** | **S3 + CloudFront (OAC)** | Hosts menu images. Replaces Vercel Blob. |
| **Config** | **SSM Parameter Store** | Model ID, guardrail ID and feature flags change without a redeploy. |
| **Observability** | **CloudWatch Logs, metrics, dashboards and alarms; X-Ray; Lambda Powertools** | Structured logs, traces that follow a request across services, and per-order AI token/latency metrics. |
| **CI/CD** | **GitHub Actions + OIDC → AWS** (no stored keys), `cdk diff` on PR, deploy on merge | Shows a secure pipeline. |
| **Cost guardrails** | **AWS Budgets** alerts, Bedrock invocation logging, WAF rate limits | |

---

## 4. Data Model (DynamoDB single-table)

Table: `Kiosk` · PK `pk` · SK `sk` · GSI1 (`gsi1pk`, `gsi1sk`) · TTL attribute `expiresAt`

| Entity | pk | sk | GSI1 | Notes |
|---|---|---|---|---|
| Category | `STORE#<storeId>` | `CAT#<seq>#<catId>` | n/a | |
| Menu item | `STORE#<storeId>` | `ITEM#<itemId>` | `CAT#<catId>` / `SEQ#<seq>` | Price stored as an **integer in centavos** |
| Customization group | `ITEM#<itemId>` | `OPT#<group>#<optId>` | n/a | Replaces the mapping table |
| Cart | `CART#<sessionId>` | `CART` | n/a | `expiresAt` = now + 2h (TTL) |
| Order | `ORDER#<orderId>` | `ORDER` | `STORE#<storeId>#STATUS#<status>` / `<createdAt>` | Kitchen queue query |
| Order line | `ORDER#<orderId>` | `LINE#<n>` | n/a | Snapshot of name and price at order time |
| Chat session | `CHAT#<sessionId>` | `MSG#<ts>` | n/a | Optional; TTL. Used for AI audit and evaluation. |

`storeId` is in the keys from the start, so adding a second store (multi-tenancy) later needs no migration. The seed script (`prisma/seed.ts`) becomes a CDK custom resource or a one-off `scripts/seed.ts` that writes batches to DynamoDB.

Prisma goes away. Instead: AWS SDK v3 `DynamoDBDocumentClient` plus a thin repository layer, with zod schemas shared between the frontend and the API.

---

## 5. AI on Bedrock

### 5.1 Ordering assistant
- **API:** Anthropic Claude on Bedrock through the Anthropic TypeScript SDK's Bedrock Mantle client (`@anthropic-ai/bedrock-sdk` → `AnthropicBedrockMantle`). The alternative is the Bedrock `Converse` API in AWS SDK v3. → *Decision #3*
- **Model:** `anthropic.claude-opus-5-5`, set through SSM so it can change without a redeploy. A kiosk is very sensitive to latency and cost, so we should also benchmark `anthropic.claude-haiku-5-5` and `anthropic.claude-sonnet-5-5` against a small eval set (§5.3) before locking in. → *Decision #2*
- **Tools:** keep the current four tools (`add_to_cart`, `remove_from_cart`, `update_cart_quantity`, `clear_cart`). Add:
  - `get_menu_item_details`, so Claude can look up options and prices instead of carrying the whole menu in the prompt
  - `get_cart`
  - Mark the tools `strict: true` so their input always matches the schema
- **Prompt caching:** the system prompt and the menu block are stable for each store, so mark them cacheable. This should give a large cut in cost and latency per turn.
- **Server-side validation:** every tool call is resolved against DynamoDB. Unknown items or options trigger a clarifying question rather than a guess. This keeps the existing `applyIntentToCart` logic.
- **Language:** the model returns a `language` field (structured output) instead of the `isTagalog` keyword check.
- **Guardrails:** denied topics (anything that isn't ordering), a PII filter and a prompt-attack filter. Log when a guardrail fires.
- **Streaming:** stream responses to the kiosk through a Lambda response-streaming function URL behind CloudFront, so the UI feels faster.

### 5.2 Voice
- The browser gets temporary credentials or a presigned Transcribe Streaming URL from the API and streams microphone audio directly to **Amazon Transcribe**. This removes the 25 MB upload path and adds live captions.
- *(Optional, later)* **Amazon Polly** reads the assistant's reply aloud for accessibility.

### 5.3 Quality and evaluation
- Build a golden set of about 50 utterances in English, Tagalog and Taglish, each with the cart it should produce. Examples: "dalawang 1-pc Chickenjoy, isa spicy", or multi-item orders with drinks.
- Run it in CI against the unit-level cart logic, and on demand against Bedrock. Track exact cart match %.
- Turn on Bedrock model invocation logging to S3 for auditing.

---

## 6. Security

- **IAM least privilege per Lambda.** For example, the AI function may only call `bedrock:InvokeModel*` on the one model ARN and apply the one guardrail.
- **No secrets in env vars.** Nothing needs an API key once OpenAI and Turso are gone.
- **Cognito auth:**
  - Kiosk: a device credential (client-credentials flow) with scopes `menu:read`, `cart:write` and `order:create`.
  - Staff: a user pool with groups `kitchen` and `admin`. The KDS needs `orders:read`/`orders:update`; the menu admin needs `menu:write`.
- **Server-side pricing:** order totals are computed from DynamoDB prices. The client only sends IDs and quantities.
- **Idempotency** on `POST /orders` (Powertools idempotency utility backed by DynamoDB), so a double-tap on the kiosk can't create two orders.
- **WAF:** AWS managed common rule set, plus per-IP rate limits that are stricter on `/ai/*`.
- **Encryption:** DynamoDB and S3 use AWS-managed KMS keys at rest (a customer-managed key in prod is optional). Everything is TLS in transit.
- **Data retention:** carts and chat logs expire through TTL; orders are kept.

---

## 7. Observability

- **Lambda Powertools (TS):** structured JSON logs carrying a correlation ID, X-Ray tracing and EMF metrics.
- **Custom metrics:**
  - `OrdersPlaced` and `OrderValue`
  - `AiTurnLatency`, `AiInputTokens`/`AiOutputTokens` and `AiToolCallFailures`
  - `GuardrailInterventions`
  - `TranscribeSessions`
- **CloudWatch dashboard** per environment, plus alarms on:
  - 5xx rate
  - AI p95 latency
  - Bedrock throttling
  - DLQ depth
  - Budget threshold
- **DLQs** on every async consumer (EventBridge targets).

---

## 8. Repo Layout (proposed)

```
/apps
  /web            Next.js kiosk + checkout + /kitchen (KDS) + /admin (menu)
/services
  /api            Lambda handlers (menu, cart, orders, ai, transcribe-token)
  /shared         zod schemas, domain types, cart logic (moved from lib/ai-cart.ts)
/infra            CDK app: stacks per concern, stage-aware (dev/prod)
  bin/kiosk.ts
  lib/{data,api,ai,auth,frontend,events,observability}-stack.ts
/scripts          seed, eval runner
/.github/workflows ci.yml (lint/test/cdk synth+diff), deploy.yml (OIDC)
```

Use pnpm workspaces; the repo already uses pnpm.

---

## 9. Phased Delivery

Each phase ends with something deployable and demoable.

**Phase 0: Foundations**
- [ ] AWS account setup: a dedicated account (or separate dev/prod accounts under AWS Organizations), Budgets alert, Bedrock model access enabled in the chosen region
- [ ] Convert the repo to a pnpm monorepo and bootstrap the CDK app
- [ ] GitHub Actions OIDC role, and CI running lint, test and `cdk synth`

**Phase 1: Data and API on AWS (OpenAI still in place)**
- [ ] DynamoDB table, repository layer and seed script
- [ ] Port menu, categories, cart and orders to API Gateway + Lambda
- [ ] Fix server-side pricing (including customizations) and add idempotency
- [ ] Point the frontend at the new API; images on S3 + CloudFront

**Phase 2: Bedrock**
- [ ] Replace `lib/openai.ts` with a Bedrock Claude client, keeping the tool schemas the same
- [ ] Prompt caching, strict tools, structured `language` field
- [ ] Bedrock Guardrails
- [ ] Response streaming to the kiosk UI
- [ ] Eval set and runner; compare candidate models

**Phase 3: Voice**
- [ ] Amazon Transcribe Streaming from the browser, with live captions
- [ ] Remove the OpenAI dependency entirely

**Phase 4: Auth, events and kitchen display**
- [ ] Cognito (kiosk device credential, staff user pool) and JWT authorizers
- [ ] DynamoDB Streams → EventBridge `order.placed`
- [ ] `/kitchen` real-time display (AppSync Events) showing the status flow pending → preparing → ready → completed
- [ ] Minimal `/admin`: toggle item availability (feeds both the menu and the AI prompt)

**Phase 5: Hardening and polish**
- [ ] WAF, alarms, dashboard, DLQs
- [ ] Frontend on Amplify or OpenNext with a custom domain (`kiosk.dionola.com` through Route 53 + ACM)
- [ ] README rewrite: architecture diagram, "Why these AWS services", cost breakdown, how to deploy
- [ ] *(Stretch)* Firehose → S3 → Athena sales analytics; Polly voice responses; Bedrock Knowledge Base for FAQs and allergens

---

## 10. Estimated Idle / Demo Cost

At portfolio traffic (hundreds of orders a month), most services stay inside or near the free tier:

| Service | Est. monthly |
|---|---|
| Lambda, API Gateway, DynamoDB on-demand, EventBridge | ~$0–2 |
| CloudFront + S3 | ~$0–1 |
| WAF (web ACL + rules) | ~$6–8 (*the biggest fixed cost*; prod only) |
| Cognito | ~$0 (inside the free tier at this MAU) |
| Bedrock | Pay per token; low single-digit dollars at demo volume, depending on the model chosen |
| Transcribe Streaming | Pay per second of audio; cents at demo volume |
| Amplify Hosting (if chosen) | ~$0–5 |

**Expected total: about $10–20/month for prod; dev close to $0.** These are rough estimates to check against AWS pricing pages.

---

## 11. Risks

| # | Risk | Mitigation |
|---|---|---|
| R1 | Amazon Transcribe may not handle Tagalog/Taglish code-switching well | Spike in Phase 0: test Transcribe on 10 recorded Taglish orders. If quality is poor, keep a fallback path: record in the browser → S3 → batch Transcribe with language ID, or keep a provider abstraction. |
| R2 | Bedrock latency is too high for a kiosk | Prompt caching, streaming, smaller model tier, Lambda kept in the same region as Bedrock |
| R3 | Next.js SSR on AWS has rough edges | Amplify Hosting supports Next 15; OpenNext is the fallback. The kiosk pages are mostly client-rendered anyway. |
| R4 | Bedrock model access or quotas in the region | Request access and quota early in Phase 0; use a cross-region inference profile if needed |
| R5 | Scope creep ("enterprise" grows without limit) | Stick to the non-goals and phase gates above |

---

## 12. Decisions Needed (let's align on these)

1. **Frontend hosting:** Amplify Hosting (fastest) vs. OpenNext on Lambda via CDK (all-in-IaC, more to show)? *Leaning: Amplify for speed, unless the "100% CDK" story matters more.*
2. **Bedrock model tier:** default Opus 5.5, or optimize the kiosk for latency and cost with Haiku/Sonnet 5.5? *Suggest: decide after the Phase 2 eval.*
3. **Bedrock API style:** Anthropic SDK Bedrock client (Claude-specific features such as prompt caching and strict tools are first-class) vs. the AWS-native `Converse` API (model-agnostic, "more AWS" on a resume)?
4. **AWS region:** `us-east-1`/`us-west-2` (widest Bedrock model availability) vs. `ap-southeast-1` (closest to the Philippines)?
5. **Account structure:** a single account with stage-prefixed stacks, or AWS Organizations with separate dev/prod accounts (more enterprise, a bit more setup)?
6. **Branding:** keep the Jollibee menu as the demo data, or move to a neutral brand with Jollibee-style data as one "tenant"? A public enterprise-style showcase using a real company's brand is worth thinking about.
7. **Scope check:** is the Phase 4 kitchen display plus the admin view in scope for v1, or stop after Phase 3?
