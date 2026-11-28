# Deployment

Everything runs in one AWS account in **`ap-southeast-1` (Singapore)**. The stack is defined in
`infra/` (CDK). The web app is hosted by **AWS Amplify Hosting**, connected to the GitHub repo.

## 1. Prerequisites (one time)

1. **AWS CLI credentials** for the account (`aws sts get-caller-identity` works).
2. **Bedrock model access**: in the Bedrock console (ap-southeast-1), open *Model access* and enable
   **Anthropic Claude Haiku 5.5**. Note the exact model id or inference profile id shown in the
   console. If the model is only offered through a cross-region inference profile (for example an
   `apac.` or `global.` prefix), use that id as `bedrockModelId`; the IAM policy already allows both forms.
3. **Transcribe language check**: if you want Tagalog recognition, confirm that `tl-PH` is supported
   for *streaming* in ap-southeast-1, then set `transcribeLanguages=en-US,tl-PH` (automatic language
   identification). Otherwise keep `en-US`.
4. **CDK bootstrap**: `cd infra && pnpm exec cdk bootstrap aws://<account>/ap-southeast-1`

## 2. Deploy the stack

```bash
cd infra
pnpm exec cdk deploy \
  -c stage=prod \
  -c budgetEmail=you@example.com \
  -c budgetLimitUsd=25 \
  -c bedrockModelId=anthropic.claude-haiku-5-5
```

This creates the DynamoDB table, the tools Lambda, the AgentCore Gateway and its Lambda target, the
Amplify compute role, and (with `budgetEmail`) the budget with its kill switch. Confirm the budget
alert email subscription when it arrives.

Stack outputs:

| Output | Use |
|---|---|
| `AmplifyComputeRoleArn` | Attach to the Amplify app as its SSR compute role |
| `AmplifyEnvironment` | JSON of the environment variables to set in Amplify |
| `GatewayUrl`, `TableName`, `ToolsFunctionName` | Reference and local testing |

You can also run the **Deploy infrastructure** GitHub workflow. It needs a repository variable
`AWS_DEPLOY_ROLE_ARN` (an IAM role trusted for GitHub OIDC) and `BUDGET_EMAIL`.

## 3. Create the Amplify app (one time, console)

1. Amplify console → *Create new app* → GitHub → this repo, branch `main`.
2. Check **"My app is a monorepo"** and set the root directory to `apps/web`. Amplify picks up
   `amplify.yml` at the repo root.
3. *App settings → IAM roles → Compute role*: choose the `AmplifyComputeRoleArn` from the stack.
4. *Environment variables*: add every key/value from `AmplifyEnvironment`, plus
   `AMPLIFY_MONOREPO_APP_ROOT=apps/web`.
5. Deploy. Check `https://<branch>.<app-id>.amplifyapp.com/api/health`: it should report
   `store: dynamodb`, `tools: gateway`, `ai: true`.
6. Optional: *Custom domain*. Add `kiosk.dionola.com` and create the CNAME it shows at your
   current DNS provider (no Route 53 hosted zone needed).
7. Set the retention of the Amplify SSR log group (`/aws/amplify/<app-id>`) in CloudWatch to 1 week.

After this, every push to `main` builds and deploys the web app automatically.

## 4. Verify

- Order by tapping: the cart persists across a reload, and checkout shows an order number.
- Open the assistant: "Dalawang Yumburger po". The cart updates, and the tools Lambda logs a `tool_call` line.
- Voice: tap the mic, speak, stop.
- Run the evals against the deployed model: `BEDROCK_MODEL_ID=<id> pnpm eval`.

## Updating

- **Web or core code**: push to `main` (Amplify builds it).
- **Tools or infrastructure**: `cdk deploy` (the Lambda bundles `packages/core`, so tool behaviour
  changes need a stack deploy as well as the Amplify build).
- **Menu**: edit `packages/core/data/menu.source.json` (or the normalizer), run `pnpm menu:build`,
  commit, and deploy both.

## Kill switch and recovery

At 100% of the monthly budget, AWS Budgets attaches `AiKillSwitchPolicy` (deny Bedrock, Transcribe
and AgentCore) to the web compute role. Chat and voice return friendly "use the menu" messages, and
tap-to-order keeps working. To restore AI, detach the policy from the role (IAM console) or reset the
budget action in the Budgets console.

## Teardown

`pnpm exec cdk destroy -c stage=prod` removes everything except the prod DynamoDB table (retained,
with deletion protection). Delete the Amplify app in its console.
