# Kiosk v2 — AWS-native restaurant ordering

This repository is being rebuilt from the v1 OpenAI kiosk into an AWS-native ordering system with six
surfaces, a server-owned order lifecycle, a Strands agent on Bedrock AgentCore, and evals that gate
agent and voice changes.

- **Approved plan:** [`PLAN.md`](./PLAN.md)
- **v1 audit:** [`docs/audit-v1.md`](./docs/audit-v1.md)
- **Architecture:** [`docs/architecture.md`](./docs/architecture.md)
- **Learn notes:** [`docs/learn/`](./docs/learn/README.md)
- **v1 baseline:** tag `v1-openai` (`01c11c6`)
- **Status:** phase 0 complete; phase 1 core complete and **waiting for the quiz answers** before phase 2
  (see [`docs/learn/phase-1.md`](./docs/learn/phase-1.md))

## Quick start

Prerequisites: Node 22+, pnpm 10, Python 3.12+, and `uv`. No Docker or Java is required; the local
DynamoDB emulator is `moto_server`.

```bash
make setup
make dev          # DynamoDB emulator (:8001), API (:8000), web (:3000)
```

`make dev` uses local fakes. It does not call AWS, PayMongo, or SMS providers.

## Layout

| Path | Purpose |
|---|---|
| `apps/web` | Next.js static export: `/kiosk`, `/order`, `/pos`, `/kitchen`, `/board`, `/admin` |
| `backend` | Python 3.12 API, domain, adapters, handlers, tests |
| `services/agent` | Strands agent on AgentCore Runtime (phase 4) |
| `infra` | AWS CDK (TypeScript) |
| `evals` | Text and voice eval datasets, runners, results |
| `docs` | Architecture, ADRs, learn notes, runbooks |

## Working agreement

Each phase ends with `docs/learn/phase-N.md` and a quiz. The next phase does not start until the quiz is
answered and corrected. Quality gates are enforced in CI: 90% line coverage, cyclomatic complexity ≤ 5,
and ≤ 100 lines per function.

## Notes

- The **US$1/month** budget is an idle cap. The full AWS stack is deployed only in short demo windows
  until the cap is raised; local development uses emulators and fakes.
- The Jollibee branding and menu are kept for this demo at the owner's request. See the audit's
  trademark-risk note.
