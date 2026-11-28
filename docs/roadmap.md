# Roadmap

## v1: AWS serverless kiosk (done in code, pending first deploy)

- [x] Monorepo: `apps/web`, `packages/core`, `services/tools`, `infra`
- [x] Menu domain model from the source data: per-group prices, required/default options, spicy split, centavos
- [x] Server-owned cart with optimistic concurrency; one cart service for taps and AI tools
- [x] Server-priced, idempotent orders (fixes client-trusted prices and dropped add-on prices)
- [x] Removed the open `GET /api/orders` endpoint and the unused checkout form that collected personal data
- [x] Ordering agent on Bedrock Converse (Claude Haiku 5.5): full tool loop, structured tool errors, prompt caching, fallback replies
- [x] Tool registry shared by Converse specs, the AgentCore Gateway schema, and the Lambda dispatcher
- [x] AgentCore Gateway (MCP, IAM auth) → Lambda target, in CDK
- [x] Voice via Amazon Transcribe Streaming (server-side PCM)
- [x] DynamoDB single table with TTL; rate limits; budget alerts + automatic AI kill switch
- [x] Tests across all layers, Playwright e2e, Lambda bundle smoke test, CI
- [x] Agent eval set (30 English/Tagalog/Taglish cases)

### Before going live
- [ ] Enable Haiku 5.5 in Bedrock (ap-southeast-1); confirm the model or inference-profile id
- [ ] Check Transcribe streaming language support for `tl-PH` in ap-southeast-1
- [ ] `cdk deploy`, create the Amplify app, point `kiosk.dionola.com` at it ([deployment.md](deployment.md))
- [ ] Run `pnpm eval` against Bedrock; tune the prompt until the score is ≥ 90%
- [ ] Host the OpenGraph thumbnail with the app (`public/`) instead of Vercel Blob

## Next

| Item | Why | Notes |
|---|---|---|
| Kitchen display + order status | Orders currently stop at `placed` | DynamoDB Streams → EventBridge → AppSync Events; Cognito for staff |
| Staff/admin menu availability | Toggle sold-out items without a deploy | Add a DynamoDB `MenuRepository` behind `Catalog` |
| Streaming replies | Faster-feeling chat | `ConverseStream` + streamed route response |
| Live voice captions | Show words while speaking | Browser → Transcribe WebSocket via presigned URL |
| Second agent reusing Gateway tools | E.g. a staff assistant; this is what Gateway was chosen for | Consider AgentCore Runtime + Memory for long sessions |
| Payments | Currently pay at the counter | |

## Deliberately deferred (fixed cost; add when traffic justifies it)

AWS WAF, CloudWatch dashboards/alarms, X-Ray, Bedrock Guardrails (per-text-unit cost on every turn),
multi-account setup. See [cost.md](cost.md).
