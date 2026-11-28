import { App } from 'aws-cdk-lib'
import { Match, Template } from 'aws-cdk-lib/assertions'
import { beforeAll, describe, expect, it } from 'vitest'
import { kioskTools } from '@kiosk/core/server'
import { KioskStack } from '../lib/kiosk-stack'

function synth(budgetEmail?: string) {
  const app = new App()
  const stack = new KioskStack(app, 'Test', {
    env: { account: '123456789012', region: 'ap-southeast-1' },
    stage: 'test',
    bedrockModelId: 'anthropic.claude-haiku-5-5',
    transcribeLanguages: 'en-US',
    budgetLimitUsd: 25,
    budgetEmail,
  })
  return Template.fromStack(stack)
}

let template: Template
beforeAll(() => {
  template = synth('owner@example.com')
})

describe('KioskStack', () => {
  it('uses an on-demand DynamoDB table with TTL', () => {
    template.hasResourceProperties('AWS::DynamoDB::GlobalTable', {
      BillingMode: 'PAY_PER_REQUEST',
      TimeToLiveSpecification: { AttributeName: 'expiresAt', Enabled: true },
      KeySchema: [
        { AttributeName: 'pk', KeyType: 'HASH' },
        { AttributeName: 'sk', KeyType: 'RANGE' },
      ],
    })
  })

  it('runs the tools Lambda on Node 22 / arm64 with DynamoDB storage', () => {
    template.hasResourceProperties('AWS::Lambda::Function', {
      Runtime: 'nodejs22.x',
      Architectures: ['arm64'],
      Environment: { Variables: Match.objectLike({ KIOSK_STORE: 'dynamodb', KIOSK_AI: 'disabled' }) },
    })
  })

  it('creates an MCP AgentCore Gateway with IAM inbound auth', () => {
    template.hasResourceProperties('AWS::BedrockAgentCore::Gateway', { ProtocolType: 'MCP', AuthorizerType: 'AWS_IAM' })
  })

  it('registers every registry tool on the Gateway Lambda target, with sessionId required', () => {
    const targets = template.findResources('AWS::BedrockAgentCore::GatewayTarget')
    const target = Object.values(targets)[0]!.Properties
    expect(target.CredentialProviderConfigurations).toEqual([{ CredentialProviderType: 'GATEWAY_IAM_ROLE' }])
    const tools = target.TargetConfiguration.Mcp.Lambda.ToolSchema.InlinePayload as Array<{ Name: string; InputSchema: { Required: string[] } }>
    expect(tools.map((t) => t.Name)).toEqual(kioskTools.map((t) => t.name))
    for (const tool of tools) expect(tool.InputSchema.Required).toContain('sessionId')
  })

  it('scopes the web role: Bedrock to one model, the Gateway by ARN, DynamoDB item actions only', () => {
    const policies = template.findResources('AWS::IAM::Policy', {
      Properties: { Roles: [{ Ref: Match.stringLikeRegexp('WebComputeRole') }] },
    })
    const statements = Object.values(policies).flatMap((p) => p.Properties.PolicyDocument.Statement) as Array<{
      Sid?: string
      Action: string | string[]
      Resource: unknown
    }>
    const bySid = Object.fromEntries(statements.map((s) => [s.Sid, s]))
    expect(JSON.stringify(bySid.Model!.Resource)).toContain('foundation-model/anthropic.claude-haiku-5-5*')
    expect(bySid.Tools!.Action).toBe('bedrock-agentcore:InvokeGateway')
    expect(bySid.Data!.Action).not.toContain('dynamodb:Scan')
    // Only Transcribe streaming (no resource-level permissions in IAM) uses "*".
    const wildcards = statements.filter((s) => s.Resource === '*').map((s) => s.Sid)
    expect(wildcards).toEqual(['Voice'])
  })

  it('deploys budget alerts and an automatic AI kill switch', () => {
    template.resourceCountIs('AWS::Budgets::Budget', 1)
    template.hasResourceProperties('AWS::Budgets::BudgetsAction', {
      ActionType: 'APPLY_IAM_POLICY',
      ApprovalModel: 'AUTOMATIC',
      ActionThreshold: { Type: 'PERCENTAGE', Value: 100 },
    })
  })

  it('skips the budget (with a warning) when no email is configured', () => {
    synth().resourceCountIs('AWS::Budgets::Budget', 0)
  })

  it('contains no resource types with a fixed monthly cost', () => {
    const fixedCost = [
      'AWS::WAFv2::WebACL',
      'AWS::SecretsManager::Secret',
      'AWS::EC2::NatGateway',
      'AWS::RDS::DBInstance',
      'AWS::RDS::DBCluster',
      'AWS::ElastiCache::CacheCluster',
      'AWS::KMS::Key',
      'AWS::Route53::HostedZone',
      'AWS::Cognito::UserPool',
      'AWS::CloudWatch::Dashboard',
      'AWS::ElasticLoadBalancingV2::LoadBalancer',
    ]
    for (const type of fixedCost) template.resourceCountIs(type, 0)
  })
})
