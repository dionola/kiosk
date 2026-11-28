# Architecture

## Goals

- **A working kiosk first**: tap-to-order never depends on AI, and AI failures degrade to "please use the menu".
- **Correct by construction**: prices, options and availability are enforced in one domain layer.
- **Serverless and pay-per-use**: idle cost of about $0, no fixed-fee resources (see [cost.md](cost.md)).
- **AWS-native AI**: Bedrock for the model, AgentCore Gateway for tools, IAM everywhere.

## Components

```
┌──────────────────────── apps/web (Amplify Hosting, Next.js SSR) ─────────────────────────┐
│ UI (React)  ──fetch──▶  API routes  ──▶  @kiosk/core container                            │
│  menu, customizer,      /api/menu        CartService · OrderService · RateLimiter         │
│  cart, AI drawer,       /api/cart[...]   OrderingAgent ─▶ BedrockConverseModel ─▶ Bedrock │
│  voice capture          /api/orders                     └▶ GatewayToolExecutor ─┐         │
│                         /api/ai/chat                       (MCP, SigV4)          │         │
│                         /api/ai/transcribe ─▶ AmazonTranscriber ─▶ Transcribe    │         │
└──────────────────────────────────────────────────────────────────────────────────┼─────────┘
                                                                                   ▼
                    AgentCore Gateway (authorizer AWS_IAM) ──▶ Lambda services/tools
                                                                 runTool() ─▶ CartService
                                                                                   │
                                      DynamoDB table ◀───────────────────────────────┘ (and web)
```

| Package | Responsibility |
|---|---|
| `packages/core` | Everything that isn't HTTP or UI: menu model, cart rules, orders, rate limiting, the agent, tool registry, AWS adapters, config and wiring (`createContainer`) |
| `apps/web` | React UI and thin route handlers: parse/validate HTTP, call a service, map `DomainError` → status |
| `services/tools` | Lambda handler that turns a Gateway invocation into `runTool(...)` |
| `infra` | CDK stack; generates the Gateway tool schema from the core tool registry |

## Request flows

### Tap to order
1. `POST /api/cart/lines` `{ itemId, quantity, selections, spicyPieces? }` with header `x-kiosk-session`.
2. `CartService.addLine` loads the stored cart, applies `cart/operations.addLine` (validates against
   the `Catalog`, applies defaults, merges identical lines), writes with a version condition, and
   retries on conflict.
3. The response is the **priced** cart; the UI renders it as is. Prices are computed from the
   catalog on every read, so a stored cart can never carry a stale or forged price.

### AI turn
1. `POST /api/ai/chat` `{ message }` → rate limits (per session, per hashed client IP, global per day).
2. `OrderingAgent.respond` builds the request:
   - `system`: rules + the full menu with ids → **prompt cache point**
   - `tools`: Converse `toolSpec`s generated from the registry → cache point
   - `messages`: the last 12 text turns from DynamoDB + a new user message holding
     `<cart>…</cart>` (fresh state with line ids) and `<customer_message>…</customer_message>`
3. Loop (max 4 model calls): when Claude returns `toolUse` blocks, **every** call is executed and
   all `toolResult`s go back in one message (`status: error` for failures).
4. In AWS, tools run through `GatewayToolExecutor`: MCP `tools/call` to AgentCore Gateway with
   `name = kiosk-tools___add_to_cart` and `sessionId` injected into the arguments. Gateway invokes
   the Lambda with its own IAM role.
5. The final text reply and the user's text are appended to the conversation; the fresh cart is returned.
6. Any model error or a loop that hits the limit returns a bilingual fallback ("please use the menu").

### Voice
The browser records with `MediaRecorder`, decodes and resamples the clip to 16 kHz mono 16-bit PCM
(`lib/client/pcm.ts`), and posts the raw bytes (max 15 s). The server streams them to Amazon
Transcribe Streaming with its IAM role and returns the text, which then goes through the normal AI turn.

### Checkout
`POST /api/orders` `{ orderId (client UUID), orderType }`. The order is built from the
server-side cart and priced from the catalog, written with `attribute_not_exists` (idempotent on
`orderId`), and given a counter-based number 100–999. Then the cart is deleted. After "Finish", the
browser starts a new session id, so the next customer starts with an empty cart and conversation.

## Data model

One DynamoDB table (`pk`, `sk`, on-demand, TTL on `expiresAt`):

| Entity | pk | sk | TTL | Notes |
|---|---|---|---|---|
| Cart | `CART#<sessionId>` | `CART` | 2 h | `lines[]` holds only choices (item, quantity, option ids, spicy split) plus `version` |
| Order | `ORDER#<orderId>` | `ORDER` | 90 days | Priced snapshot of the lines, total, order number, menu version |
| Order counter | `COUNTER#ORDER` | `COUNTER` | none | Atomic `ADD` |
| Conversation | `CHAT#<sessionId>` | `CHAT` | 2 h | Last 40 text turns |
| Rate limit | `RL#<rule>#<key>#<window>` | `RL` | 2× window | Atomic `ADD` counter |

Every access is a single-item get/put/update/delete by key, so the IAM policies grant only
`GetItem/PutItem/UpdateItem/DeleteItem` (no Scan or Query). Reads also check `expiresAt`, because
DynamoDB deletes expired items lazily.

## Menu model

`menu.source.json` (scraped) → `normalizeMenu()` → `menu.json` (committed, zod-validated):

- **Option groups** carry rules: `required`, `minSelect`/`maxSelect`, `defaultOptionId`, and
  **their own prices**. "Coke - Regular" is ₱0 in `choose-drink` (meals) and +₱20 in `add-drink`.
- Drink upsizes are a separate `upsize-drink` group, not a fake "drink".
- Multi-piece Chickenjoy items have `spicySplit.pieces` instead of a single chicken type.
- Redundant combo items and duplicates are removed by the normalizer, with a report.

## Security model

- **No secrets.** Each runtime has an IAM role: the Amplify compute role (DynamoDB items, one Bedrock
  model, `InvokeGateway` on one Gateway, Transcribe streaming), the Lambda role (DynamoDB items),
  and the Gateway role (invoke one Lambda).
- **Gateway inbound auth is `AWS_IAM`**: only principals with `bedrock-agentcore:InvokeGateway` on
  this Gateway ARN can call tools. The `sessionId` argument is therefore trusted: it is set by the app,
  never by the model.
- **Session ids** are random UUIDs that act as bearer tokens for one customer's cart (a kiosk has no
  accounts). Orders can only be replayed by the session that created them.
- **Prompt injection**: customer text is delimited, the closing tag is stripped from input, and the
  model can only act through validated tools scoped to the caller's session.
- **Abuse and cost**: per-session, per-client (hashed IP) and global rate limits; message ≤ 500
  chars; clips ≤ 15 s; Budget kill switch.

## Observability (minimal by design)

Structured JSON log lines (`ai_turn` with tool calls, token usage and a degraded flag; `tool_call` in
the Lambda), with 1-week retention. No dashboards or alarms in v1; they are fixed-cost and
listed in the [roadmap](roadmap.md).
