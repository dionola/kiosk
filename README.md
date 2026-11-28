# AI ordering kiosk on AWS

[![kiosk](https://ejyic7eskr7jje45.public.blob.vercel-storage.com/jollibee-thumbnail.png)](https://kiosk.dionola.com)

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat&logo=typescript&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-000000?style=flat&logo=nextdotjs&logoColor=white)
![AWS CDK](https://img.shields.io/badge/AWS_CDK-FF9900?style=flat&logo=amazonwebservices&logoColor=white)
![Amazon Bedrock](https://img.shields.io/badge/Amazon_Bedrock-01A88D?style=flat&logo=amazonwebservices&logoColor=white)
![DynamoDB](https://img.shields.io/badge/DynamoDB-4053D6?style=flat&logo=amazondynamodb&logoColor=white)
![AWS Lambda](https://img.shields.io/badge/AWS_Lambda-FF9900?style=flat&logo=awslambda&logoColor=white)

A self-service food ordering kiosk where customers tap the menu **or** talk to an AI ordering
agent in English, Tagalog or Taglish ("Dalawang 1-pc Chickenjoy, isa spicy"). It is built as a
**serverless, fully pay-per-use AWS application**: when nobody is ordering, it costs about $0.

## Architecture

```
 Kiosk browser ──HTTPS──▶ AWS Amplify Hosting (Next.js SSR + API routes)
                               │  IAM compute role, no API keys anywhere
          ┌────────────────────┼──────────────────────────────┬───────────────────────┐
          ▼                    ▼                              ▼                       ▼
   Amazon DynamoDB     Amazon Bedrock (Converse)     Bedrock AgentCore Gateway   Amazon Transcribe
   carts · orders ·    Claude Haiku 5.5              MCP · AWS_IAM auth          Streaming (voice)
   chat · rate limits  ordering agent loop                 │
          ▲                                                ▼
          └──────────────────────────────────── AWS Lambda: cart tools
                                                (same domain code as the web app)
   AWS Budgets ─▶ alerts + automatic kill switch for paid AI services
```

**How an AI turn works:** the API route loads the server-side cart and conversation, then calls
Claude on Bedrock with the menu (prompt-cached) and the tool definitions. When Claude asks for a
tool such as `add_to_cart`, the app calls it through **AgentCore Gateway** over MCP with a SigV4-signed
request. Gateway invokes the tools Lambda, which validates the request against the menu, updates
DynamoDB, and returns the result, or a structured error that Claude explains to the customer.

More detail: [docs/architecture.md](docs/architecture.md).

## Why it's built this way

| Decision | Reason |
|---|---|
| Server owns cart, chat and prices | The browser sends intents, never prices: no client-side tampering, and UI taps and AI calls can't overwrite each other (optimistic concurrency) |
| One domain package for every runtime | The UI routes and the Gateway Lambda run the *same* cart rules, so behaviour can't drift |
| Model proposes, code decides | Tools take ids and are validated against the menu. Claude handles language; the code is the source of truth |
| Bedrock Converse + Haiku 5.5 | AWS-native, model-swappable with one setting; Haiku keeps kiosk replies fast and cheap |
| AgentCore Gateway for tools | Tools are an MCP service other agents can reuse, with IAM auth and no shared secrets ([ADR 0005](docs/adr/0005-agentcore-gateway-for-tools.md)) |
| Menu as versioned data | Prices and option rules are reviewed in git and tested; no seeding step |
| Pay-per-use only | A CDK test fails if a fixed-cost resource (WAF, NAT, RDS, …) is added |

All decisions are recorded in [docs/adr](docs/adr).

## Cost

About **$0/month idle**. In use, an AI chat turn costs about $0.0005 and a voice clip about $0.006. A
budget action automatically turns off Bedrock and Transcribe at the monthly limit, while
tap-to-order keeps working. See [docs/cost.md](docs/cost.md).

## Quality

- **~120 automated tests**: domain rules, agent loop (scripted model), DynamoDB adapters,
  HTTP contracts, Gateway Lambda, CDK assertions, Playwright end-to-end, and a smoke test of the
  bundled Lambda artifact
- **Agent evals**: 30 English/Tagalog/Taglish conversations scored against real Bedrock by the
  resulting cart (`pnpm eval`)
- CI on every push: typecheck, lint, tests, build, e2e, CDK synth

## Run locally

```bash
corepack enable
pnpm install
pnpm dev            # http://localhost:3000, in-memory store, no AWS account needed for tap-to-order
pnpm check          # typecheck + lint + tests
```

The AI assistant locally uses your AWS credentials for Bedrock. Set `KIOSK_AI=disabled` to work
without them. See [docs/development.md](docs/development.md).

## Deploy

`cdk deploy` the stack, then connect the repo in Amplify Hosting:
[docs/deployment.md](docs/deployment.md).

## Repository

| Path | What |
|---|---|
| `apps/web` | Next.js kiosk UI and API routes |
| `packages/core` | Menu, cart, orders, AI agent, tools, AWS adapters |
| `services/tools` | AgentCore Gateway Lambda target |
| `infra` | AWS CDK stack |
| `docs` | Architecture, deployment, cost, ADRs, roadmap |
