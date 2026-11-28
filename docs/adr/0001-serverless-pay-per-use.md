# 0001: Serverless, pay-per-use AWS

**Status:** Accepted

## Context
This is a portfolio piece that is idle almost all the time and sees short bursts of demo traffic.
It should show production-grade AWS practice without a monthly bill.

## Decision
Use only services billed per request, token, second or GB: Amplify Hosting (Next.js SSR), DynamoDB
on-demand, Lambda, Bedrock, AgentCore Gateway, Transcribe. One AWS account, region `ap-southeast-1`.
Infrastructure as code in AWS CDK (TypeScript). A CDK test fails if a known fixed-cost resource is added.

## Consequences
- Idle cost is about $0. Abuse protection comes from app-level rate limits and a Budget kill switch
  instead of WAF.
- The Amplify app is connected to GitHub in the console (a one-time step); everything else is in CDK.
- No separate API Gateway layer: Amplify runs the Next.js route handlers. The domain package keeps a
  clean boundary, so the API can move to API Gateway + Lambda later without rewriting logic.
