# Build backlog

## Done

- [x] Audit v1, tag `v1-openai`
- [x] Plan, two-track monorepo, shared contracts/UI
- [x] Server-owned menu, cart, pricing/VAT, order state machine, idempotency
- [x] DynamoDB single table + GSIs + events; conventional Postgres + Drizzle
- [x] Kiosk, phone, POS, kitchen display, public board, admin availability
- [x] Order tracking + digital receipt
- [x] Counter cash/GCash/Maya, split tender, change
- [x] Senior/PWD capture + BIR VAT/discount
- [x] QR Ph demo provider, manager refunds/voids
- [x] Printable 80 mm receipt
- [x] SMS opt-in and ready notification with fake provider
- [x] Local SSE realtime for POS, kitchen, board

## Remaining

### Phase 3 — admin + reports
- [x] Admin: edit menu items (name, price, description, image, availability)
- [x] Admin: create items and archive (soft delete)
- [ ] Admin: option groups, modifiers, combos, availability schedules
- [ ] Admin: staff management, discounts, audit log viewer
- [ ] Shifts: open/close, cash count, variance
- [x] Daily sales report (shared UI, both APIs, CSV export)
- [ ] X/Z readings, open/close shift totals
- [ ] Thermal ESC/POS bridge

### Phase 4 — agent + evals
- [ ] Strands agent on AgentCore Runtime
- [ ] AgentCore Gateway + 8 MCP tools
- [ ] AgentCore Memory for session context
- [ ] Chat UI on kiosk/phone
- [ ] Taglish preprocessing, aliases, clarification
- [ ] Text eval dataset + runner + v1 baseline
- [ ] CI eval gates + results history

### Phase 5 — voice + evals
- [ ] `TtsProvider`; Polly (English) + Google `fil-PH`
- [ ] Transcribe streaming `tl-PH` + vocabulary
- [ ] Voice UI, captions, fallback
- [ ] Voice eval dataset (WER + cart match)
- [ ] Voice CI/nightly budget guard

### Phase 6 — auth + offline
- [ ] Real staff auth/roles (Cognito in AWS; local adapter)
- [ ] Offline POS queue + replay + conflict UI
- [ ] Semaphore/AWS End User Messaging live provider
- [ ] PayMongo live QR + webhook

### Phase 7 — production
- [ ] AppSync Events production adapter
- [ ] Full CDK stacks + Amplify Hosting
- [ ] OIDC deploy workflow + smoke test
- [ ] CloudWatch dashboards, alarms, budgets
- [ ] Playwright six-surface e2e
- [ ] Load test + cost report
- [ ] README demo video, eval results, final ADRs
- [ ] Fix Vercel project Root Directory to `apps/conventional`
