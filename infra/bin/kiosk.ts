import { App } from 'aws-cdk-lib'
import { KioskStack } from '../lib/kiosk-stack'

const app = new App()
const ctx = (key: string) => app.node.tryGetContext(key) as string | undefined
const stage = ctx('stage') ?? 'prod'

new KioskStack(app, `Kiosk-${stage}`, {
  stage,
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: ctx('region') ?? 'ap-southeast-1' },
  bedrockModelId: ctx('bedrockModelId') ?? 'anthropic.claude-haiku-5-5',
  transcribeLanguages: ctx('transcribeLanguages') ?? 'en-US',
  budgetLimitUsd: Number(ctx('budgetLimitUsd') ?? 25),
  budgetEmail: ctx('budgetEmail'),
})
