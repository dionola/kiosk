# Cost

Rule for this project: **no resource with a fixed monthly fee.** Everything is billed per request,
token, second or GB, or falls inside always-free allowances. `infra/test/kiosk-stack.test.ts` fails if
a known fixed-cost resource type appears in the stack.

Figures below are estimates for `ap-southeast-1`. Check the AWS pricing pages before relying on them.

## Idle: about $0 / month

| Service | Why it's ~$0 idle |
|---|---|
| Amplify Hosting | No monthly fee; build minutes and SSR requests are billed per use; storage is cents |
| DynamoDB on-demand | Per request; storage is tiny (TTL deletes carts, chats and rate-limit counters) |
| Lambda | Per invocation |
| AgentCore Gateway | Per tool invocation (a handful of indexed tools, no semantic search) |
| Bedrock, Transcribe | Per token / per second of audio |
| IAM, Budgets (alerts + one action) | Free |
| CloudWatch Logs | Per GB ingested; one structured line per AI turn or tool call, 1-week retention |

## Per use (approximate)

| Action | Cost |
|---|---|
| AI chat turn (Haiku 5.5, menu prompt cached, 1–2 model calls) | ~$0.0005–0.001 |
| Voice clip (Transcribe Streaming, 15 s minimum billing) | ~$0.006 (**the most expensive per-use item**) |
| Tool call through Gateway + Lambda + DynamoDB | fractions of a cent |
| Page load or API call | fractions of a cent (the menu response is CDN-cacheable) |
| Deploy (Amplify build ~3–4 min) | ~$0.03–0.04 |

**Example month:** 200 demo orders × 5 AI turns, half of them spoken ≈ $1 AI + $3 voice + <$1 the rest ≈ **$5**.

## Guardrails

1. **Rate limits** (DynamoDB counters): AI 40/hour per session, 120/hour per client, 2,000/day
   overall; voice 30/hour per session, 60/hour per client, 600/day overall.
2. **Hard caps**: message ≤ 500 chars, ≤ 12 history turns, ≤ 4 model calls per turn, clip ≤ 15 s,
   `maxTokens` 2048.
3. **Budget alerts** at 20%, 40% and 80% of the monthly limit (default $25).
4. **Kill switch** at 100%: a budget action attaches a Deny policy for Bedrock, Transcribe and
   AgentCore to the web role. AI turns off, and tap-to-order keeps working.

## Deliberately not used (fixed cost)

AWS WAF (~$6–8/mo), Secrets Manager, NAT gateways, RDS/Aurora, ElastiCache, KMS customer-managed keys,
Route 53 hosted zone, CloudWatch dashboards, Cognito machine-to-machine clients. The roadmap lists
when each would be worth adding.
