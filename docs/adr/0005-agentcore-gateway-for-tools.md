# 0005: Serve AI tools through Amazon Bedrock AgentCore Gateway

**Status:** Accepted

## Context
The ordering agent needs a handful of cart tools. They could run in-process (lowest latency), or as a
managed MCP service through AgentCore Gateway. The product roadmap includes more agents
(staff/kitchen assistant, mobile ordering) that will need the same tools, and the team already uses
Gateway elsewhere.

## Decision
- Define tools once in a registry in `packages/core` (zod input schema + handler that calls a domain service).
- Deploy them as a **Lambda target** on an **AgentCore Gateway** (protocol MCP, inbound authorizer
  **`AWS_IAM`**, outbound `GATEWAY_IAM_ROLE`). CDK generates the target's inline tool schema from the registry.
- The agent loop stays in the web app (Converse) and calls tools through a `ToolExecutor` interface:
  `GatewayToolExecutor` (MCP over streamable HTTP, SigV4-signed) in AWS, `LocalToolExecutor` in
  tests and local development.
- `sessionId` is part of the Gateway schema but hidden from the model; the executor injects it from the request.

## Alternatives considered
- **In-process only:** simplest and fastest, but tools can't be reused by other agents and there's no central governance. The `LocalToolExecutor` remains for local development.
- **Cognito JWT inbound auth:** needs a machine-to-machine client and secret handling (and M2M
  pricing). IAM auth gives the same isolation with no secrets.
- **AgentCore Runtime for the agent:** per-session microVMs add cold starts and a container build
  for a short request/response turn. Worth revisiting for long-running staff agents.

## Consequences
- Each tool call adds a network hop (Gateway → Lambda), roughly 100–300 ms.
- Tools are an MCP service any authorized agent can use. Adding a tool to the registry updates the
  model specs and the Gateway schema together, and `infra/test` checks they match.
- The Lambda and the web app must be deployed from the same commit when tool behaviour changes.
