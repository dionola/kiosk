# Kiosk → AWS Serverless Plan (v1)

> Status: **Aligned, v1 scope locked** · Last updated: 2026-11-28

## 1. Goal

Move the AI ordering kiosk from Vercel + Turso + OpenAI to an **AWS-native, fully pay-per-use** stack, built around Amazon Bedrock. v1 is **the kiosk only**: menu, cart, AI ordering tools, voice and checkout. It has to work well and cost **about $0 when nobody is using it**.

### Decisions (locked)

| # | Decision | Choice |
|---|---|---|
| 1 | Hosting | **AWS Amplify Hosting** (Next.js SSR, API routes included) |
| 2 | Model | **Claude Haiku 5.5 on Bedrock** |
| 3 | Bedrock API | **AWS-native Bedrock `Converse` API** (AWS SDK v3) |
| 4 | Region | **`ap-southeast-1` (Singapore)** |
| 5 | Accounts | **One AWS account** |
| 6 | Branding | **Keep Jollibee** |
| 7 | v1 scope | **Kiosk + working AI tools.** No kitchen display, admin or staff auth |

### Cost rule for v1
**Nothing with a fixed monthly fee.** Every service either bills only per request, token, second or GB, or sits inside the always-free tier. Any fixed-cost or per-request "enterprise" add-on that isn't needed for the kiosk to work is deferred (§8).

---

## 2. v1 Architecture

```
 Kiosk browser
     │
     ▼
 AWS Amplify Hosting  (CDN + Next.js SSR, incl. app/api/* route handlers)
     │  IAM "SSR compute role" (no API keys anywhere)
     ├────────────▶ DynamoDB (on-demand)    menu · carts (TTL) · orders · rate limits (TTL)
     ├────────────▶ Bedrock Converse        Claude Haiku 5.5 + the cart tools
     └────────────▶ Transcribe Streaming    (browser streams mic audio through a presigned URL
                                             minted by an API route)

 AWS Budgets ─▶ email alerts + "kill switch" action (attaches a Deny-Bedrock/Transcribe
               policy to the compute role if spend crosses a threshold)
```

The only AWS services involved are **Amplify, DynamoDB, Bedrock, Transcribe, IAM and Budgets.**

Notes:
- **No separate API Gateway or Lambda stack.** Amplify runs the existing Next.js route handlers as managed SSR compute. The code structure barely changes; only the data, AI and voice clients are swapped.
- **IaC stays small:** a CDK stack (TypeScript) for the DynamoDB table, the SSR compute IAM role and the budget/kill switch. The Amplify app is connected to the GitHub repo, so every push to `main` builds and deploys automatically.
- **Menu images** move from Vercel Blob into `public/` and are served by Amplify's CDN. No extra bucket.
- **Domain:** keep the current DNS provider and point `kiosk.dionola.com` at Amplify with a CNAME. No Route 53 hosted zone ($0.50/mo).

---

## 3. Baseline Cost

### Idle: about $0/month
| Item | Idle cost |
|---|---|
| Amplify Hosting | No monthly fee. Storage for build artifacts is a few cents at most. |
| DynamoDB on-demand | $0. The table is tiny, inside the always-free 25 GB. |
| Bedrock / Transcribe | $0 (billed only when used) |
| IAM, Budgets alerts + kill-switch action | $0 |
| CloudWatch Logs (Amplify SSR logs land here automatically) | ~$0 with 3-day retention and errors-only logging |

### Per use (rough, to verify against current AWS pricing pages for `ap-southeast-1`)
| Action | Approx. cost |
|---|---|
| One AI chat turn (Haiku 5.5, ~3k input tokens with a cached menu prompt, ~300 output) | **~$0.0005** |
| One voice utterance (Transcribe Streaming, billed with a 15 s minimum) | **~$0.006**. Voice is the most expensive per-use item. |
| One page load or API call (Amplify SSR + DynamoDB) | fractions of a cent |
| One deploy (Amplify build, ~3–4 min) | ~$0.03–0.04 |

**Example month:** 200 demo orders × 5 AI turns, half of them spoken ≈ **$0.50 AI + $3 voice + <$0.50 everything else ≈ $4**. A month with no visitors costs about $0.

### Abuse and cost protection without WAF ($0 fixed)
- **Rate limits in DynamoDB:** a counter per session and per IP with a TTL, for example 30 AI turns per session per hour and 200 per day across the whole site. Each check is one cheap write.
- **Hard caps in code:**
  - Bedrock `maxTokens` around 400
  - User messages up to 500 characters
  - Chat history trimmed to the last 10 messages
  - Voice clips up to 15 s
- **Budgets:** email alerts at $5, $10 and $20. At $25 a **budget action automatically attaches a Deny policy** for Bedrock and Transcribe to the compute role. The kiosk keeps working with tap-to-order and only the AI is switched off. Free for the first two action-enabled budgets.

---

## 4. AI Tools: What Exists Today and What v1 Keeps

Inventory from the current code (`lib/openai.ts`, `lib/ai-cart.ts`):

| Tool | What it does | Test coverage today |
|---|---|---|
| `add_to_cart` | Adds one or more items. Fuzzy name matching against the menu. Customizations (`{ "Add a Drink": "Pineapple Juice" }`) are matched by group and option. Defaults the Chickenjoy type to Regular. Identical items merge into one line. | ✅ add, ✅ merge, ✅ default chicken type |
| `remove_from_cart` | Removes items by ID or name | ✅ remove by name |
| `update_cart_quantity` | Sets a new quantity for an existing item | ❌ none |
| `clear_cart` | Empties the cart | ❌ none |
| *(prompt rules)* | Splits multi-item requests into separate items, handles "ala carte"/solo, size fallback, spicy/regular bucket split, asks to clarify unknown items, replies in English/Tagalog/Taglish to match the customer | ❌ none (LLM behavior) |

The 3 existing unit tests pass.

**v1 keeps exactly these four tools. No new tools.** The work is to *prove they work* before and after the switch to Bedrock (Phase 0).

---

## 4a. Tool Architecture: v1 and How It Grows

### Stage 1 (v1): in-process tools, built so they can move to a gateway later
- **Tool registry:** each tool is defined once, with a name, description, zod input schema (→ JSON Schema for Converse `toolSpec`) and a handler.
- **Handlers call domain services** (`cartService`, `menuService`), never DynamoDB directly. The same services back the REST routes.
- **Every handler receives a `ToolContext`** (`sessionId`, `storeId`, caller scopes), so authorization is per tool from day one.
- **Hide execution behind a `ToolExecutor` interface.** v1 has one implementation, `LocalExecutor`. An `McpExecutor` (AgentCore Gateway) can be added later without touching the agent loop.
- **Full tool loop:** run every `toolUse` and return a `toolResult` for each, with errors sent back to the model. At most 3 iterations. Inputs are validated, and the server enforces prices and limits.

### Stage 2: more features in the same app (KDS, availability, promos, loyalty)
- Keep tools in-process, grouped by domain: `menu`, `cart`, `orders`, `promos`, `loyalty`.
- **Each agent gets only its own subset of tools:**
  - The customer ordering agent gets menu, cart, promos and loyalty lookups.
  - A staff ops agent gets order status and item availability.
- The scopes in `ToolContext` (from Cognito) decide which tools each caller may run.

### Stage 3: shared tools and multiple agents → AgentCore Gateway
Move a domain's tools behind **AgentCore Gateway** when any of these become true:
- A tool is used by **more than one agent or app** (kiosk, staff assistant, mobile ordering)
- A tool belongs to **another team or system** (POS, payments, inventory/ERP, CRM), or wraps an external SaaS
- You need **central auth and credentials**: inbound JWT from Cognito, outbound credentials for third parties through AgentCore Identity
- There are **too many tools to send on every request,** so you need Gateway's semantic tool search
- You need **governance and audit across agents** rather than per app

Target shape at that point:
```
 Agents (kiosk ordering · staff ops · mobile) ──MCP──▶ AgentCore Gateway ──▶ Lambda targets (menu, orders, loyalty)
   └─ latency-critical cart tools stay in-process       │   Cognito JWT in      ──▶ OpenAPI targets (POS, payments)
                                                         └─ AgentCore Identity ──▶ external SaaS
```
- **Hybrid on purpose:** the kiosk's hot path (cart add, remove, update) stays in-process for latency; cross-domain and shared tools go through Gateway.
- Long-running or stateful agents (such as a staff assistant with memory) can move to **AgentCore Runtime + Memory**. The kiosk's request/response turns don't need it.
- Gateway and AgentCore are billed per use (invocations, tool search, indexed tools); check current pricing before adopting them.

---

## 5. Data Model (DynamoDB single table)

Table `Kiosk`, PK `pk`, SK `sk`, TTL attribute `expiresAt`. No GSIs needed in v1.

| Entity | pk | sk | Notes |
|---|---|---|---|
| Category | `MENU` | `CAT#<seq>#<id>` | |
| Menu item | `MENU` | `ITEM#<id>` | Price as an **integer in centavos**; customization options embedded as a list |
| Cart | `CART#<sessionId>` | `CART` | TTL 2h |
| Order | `ORDER#<orderId>` | `ORDER` | Line items embedded, with name and price captured at order time |
| Rate limit | `RL#<scope>#<key>#<window>` | `RL` | Atomic counter, TTL = end of the window |

The whole menu is one `Query` on `pk = MENU`. It is cached in memory per warm instance and used both for the AI prompt and the menu API. Prisma and libSQL are removed; access goes through `DynamoDBDocumentClient` with a thin repository module and the existing zod types.

---

## 6. Fixes Included in v1

1. **Prices are computed on the server.** `POST /api/orders` takes only item IDs, quantities and customization IDs, and looks prices up in DynamoDB. Today the client-sent price is trusted.
2. **Customization prices are included** in the order total. They are currently dropped.
3. **Remove `GET /api/orders`.** Nothing in the kiosk calls it, and it currently exposes every order.
4. **Idempotent order creation:** the client generates `orderId` and the write is a conditional put (`attribute_not_exists`). A double-tap can't create two orders.
5. **Language comes from the model.** Replace the `isTagalog` keyword check with a `language` field the model returns, via a tiny `set_reply_language` field on the tool call or a structured final line.

---

## 7. Delivery Phases

**Phase 0: Prove the tools work, and set up AWS**
- [ ] Expand `lib/ai-cart.test.ts`: update quantity, clear, drink/side customizations, add-on prices, multiple items in one call, unknown item does nothing, spicy chicken type
- [ ] Add `scripts/eval.ts`: about 30 English/Tagalog/Taglish utterances, each with the cart it should produce. Run them against the *current* OpenAI path to get a baseline score.
- [ ] AWS: enable Bedrock model access for Haiku 5.5 in `ap-southeast-1`, and confirm the model ID. If Haiku 5.5 isn't served in-region, use the APAC cross-region inference profile; requests may then be processed in other APAC regions.
- [ ] AWS: **check Transcribe Streaming language support for Tagalog (Filipino) in `ap-southeast-1`**, and test 5–10 recorded Taglish orders (risk R1)
- [ ] AWS: Budgets alerts + kill-switch action, CDK bootstrap

**Phase 1: Data on DynamoDB**
- [ ] CDK: `Kiosk` table + SSR compute role
- [ ] Seed script → DynamoDB
- [ ] Swap `lib/db.ts` and the menu/categories/cart/orders routes to DynamoDB
- [ ] Fixes 1–4 from §6

**Phase 2: Bedrock**
- [ ] Replace `lib/openai.ts` with a Bedrock `Converse` client: the same system prompt, the four tools as `toolSpec` JSON schemas, `cachePoint` after the system prompt and menu, `maxTokens` cap
- [ ] Fix 5 (language field)
- [ ] Rate limiting (§3)
- [ ] Re-run `scripts/eval.ts`. **Gate: Haiku 5.5 must match or beat the OpenAI baseline.** If it falls short, tune the prompt before moving on.

**Phase 3: Voice on Transcribe**
- [ ] `POST /api/ai/transcribe-url` returns a short-lived presigned Transcribe Streaming WebSocket URL
- [ ] The browser streams PCM mic audio and shows live captions; the final transcript goes into the existing chat flow
- [ ] 15 s clip cap

**Phase 4: Deploy and cut over**
- [ ] Amplify app connected to GitHub, compute role attached, CloudWatch log retention set to 3 days
- [ ] `kiosk.dionola.com` CNAME → Amplify
- [ ] Remove the OpenAI, Turso, Prisma and Vercel config/dependencies
- [ ] README: architecture diagram, "Why these AWS services", the cost table above, how to deploy

---

## 8. Deferred (not v1, deliberately)

| Item | Why deferred |
|---|---|
| AWS WAF | ~$6–8/mo fixed. DynamoDB rate limits + Budgets kill switch cover the risk for a portfolio piece. |
| API Gateway + standalone Lambdas | Amplify SSR already runs the API, and a second layer adds moving parts |
| Cognito, staff auth, kitchen display, admin | Out of v1 scope |
| EventBridge, DynamoDB Streams, AppSync | Only needed for the kitchen display and analytics |
| Bedrock Guardrails | Billed per text unit, which could roughly double the cost per AI turn. The system prompt and server-side validation of every tool call cover v1. |
| X-Ray, Powertools, custom metrics, dashboards, alarms | Dashboards and alarms are per-item charges, and they're more than v1 needs. v1 keeps only errors-only logs with short retention. |
| Bedrock invocation logging | Extra storage and logs; not needed |
| Response streaming | Nice UX but optional; revisit after Phase 2 if Haiku latency feels slow |
| Polly voice replies, Knowledge Base (FAQ/allergens), analytics | Stretch goals |

---

## 9. Risks

| # | Risk | Mitigation |
|---|---|---|
| R1 | Transcribe may not support Tagalog streaming in-region, or may handle Taglish poorly | Checked in Phase 0. Fallbacks: (a) en-US with Tagalog custom vocabulary, (b) keep OpenAI transcription behind a flag until a good AWS option is confirmed |
| R2 | Haiku 5.5 is less accurate than the current model on multi-item or customization orders | The eval gate in Phase 2; prompt tuning; switching tier is one config value |
| R3 | Haiku 5.5 isn't available in `ap-southeast-1` | APAC cross-region inference profile |
| R4 | Rough edges with Next.js 15 SSR on Amplify | Kiosk pages are mostly client-rendered; validate with an early deploy in Phase 1 |
| R5 | Surprise bill | Pay-per-use only, hard caps, rate limits, budget kill switch |
