# 0004: Amazon Bedrock Converse API with Claude Haiku 5.5

**Status:** Accepted

## Context
The prototype used the OpenAI API with an API key. The goal is an AWS-native stack with no secrets
and low latency on a kiosk.

## Decision
- Call Claude Haiku 5.5 on Amazon Bedrock through the **Converse API** (`@aws-sdk/client-bedrock-runtime`),
  authenticated by the runtime's IAM role.
- The model id is configuration (`BEDROCK_MODEL_ID`), so changing models is one setting, validated by `pnpm eval`.
- Use prompt caching (`cachePoint` after the system prompt and after the tools), cap `maxTokens`, and
  send no sampling parameters (Haiku 5.5 rejects non-default values).
- Put volatile context (the current cart) in the latest user message, after the cached prefix.
- Run a real tool loop: execute every `toolUse`, return every `toolResult` (with `status: error` on
  failure), at most 4 model calls per turn, then a fallback reply.

## Consequences
- No API keys. The IAM policy is scoped to one model (foundation model + inference profile ARNs).
- Converse is model-agnostic; Claude-specific features beyond caching and tools would need
  `additionalModelRequestFields` (supported through `BEDROCK_ADDITIONAL_FIELDS`).
