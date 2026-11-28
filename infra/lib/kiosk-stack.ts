import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { kioskTools, toGatewayToolSchemas } from '@kiosk/core/server'
import { Annotations, CfnOutput, Duration, RemovalPolicy, Stack, Tags } from 'aws-cdk-lib'
import type { StackProps } from 'aws-cdk-lib'
import * as agentcore from 'aws-cdk-lib/aws-bedrockagentcore'
import * as budgets from 'aws-cdk-lib/aws-budgets'
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb'
import * as iam from 'aws-cdk-lib/aws-iam'
import * as lambda from 'aws-cdk-lib/aws-lambda'
import { NodejsFunction, OutputFormat } from 'aws-cdk-lib/aws-lambda-nodejs'
import * as logs from 'aws-cdk-lib/aws-logs'
import type { Construct } from 'constructs'

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

export const GATEWAY_TARGET_NAME = 'kiosk-tools'

export interface KioskStackProps extends StackProps {
  stage: string
  bedrockModelId: string
  transcribeLanguages: string
  budgetLimitUsd: number
  /** Budget alerts and the AI kill switch need an address to notify. */
  budgetEmail?: string
}

/**
 * Everything the kiosk needs in AWS, all pay-per-use (no fixed monthly fees):
 *   DynamoDB table · tools Lambda · AgentCore Gateway (MCP, IAM auth) ·
 *   IAM role for Amplify SSR compute · Budget alerts + AI kill switch.
 * The Amplify Hosting app itself is connected to GitHub in the console (docs/deployment.md).
 */
export class KioskStack extends Stack {
  constructor(scope: Construct, id: string, props: KioskStackProps) {
    super(scope, id, props)
    const prod = props.stage === 'prod'
    Tags.of(this).add('project', 'kiosk')
    Tags.of(this).add('stage', props.stage)

    // ---------- Data ----------
    const table = new dynamodb.TableV2(this, 'Table', {
      partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'sk', type: dynamodb.AttributeType.STRING },
      billing: dynamodb.Billing.onDemand(),
      timeToLiveAttribute: 'expiresAt',
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: prod },
      deletionProtection: prod,
      removalPolicy: prod ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY,
    })
    const itemActions = ['dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:UpdateItem', 'dynamodb:DeleteItem']

    // ---------- Tools Lambda (AgentCore Gateway target) ----------
    const toolsLogGroup = new logs.LogGroup(this, 'ToolsLogs', {
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: RemovalPolicy.DESTROY,
    })
    const toolsFn = new NodejsFunction(this, 'ToolsFunction', {
      description: 'Kiosk AI tools behind AgentCore Gateway',
      entry: path.join(repoRoot, 'services/tools/src/handler.ts'),
      handler: 'handler',
      projectRoot: repoRoot,
      depsLockFilePath: path.join(repoRoot, 'pnpm-lock.yaml'),
      runtime: lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 512,
      timeout: Duration.seconds(10),
      logGroup: toolsLogGroup,
      environment: {
        KIOSK_STORE: 'dynamodb',
        KIOSK_TABLE_NAME: table.tableName,
        KIOSK_AI: 'disabled',
        KIOSK_VOICE: 'disabled',
      },
      // Bundle the AWS SDK too: pinned versions, and the artifact runs anywhere (smoke-tested in CI).
      bundling: { format: OutputFormat.CJS, minify: true, sourceMap: true, target: 'node22', externalModules: [] },
    })
    toolsFn.addToRolePolicy(new iam.PolicyStatement({ actions: itemActions, resources: [table.tableArn] }))

    // ---------- AgentCore Gateway ----------
    const gatewayRole = new iam.Role(this, 'GatewayRole', {
      assumedBy: new iam.ServicePrincipal('bedrock-agentcore.amazonaws.com', {
        conditions: { StringEquals: { 'aws:SourceAccount': this.account } },
      }),
      description: 'Lets AgentCore Gateway invoke the kiosk tools Lambda',
    })
    toolsFn.grantInvoke(gatewayRole)

    const gateway = new agentcore.CfnGateway(this, 'Gateway', {
      name: `kiosk-${props.stage}`,
      description: 'MCP gateway for the kiosk ordering agent tools',
      protocolType: 'MCP',
      // Callers sign requests with SigV4; only the web app role is allowed to invoke.
      authorizerType: 'AWS_IAM',
      roleArn: gatewayRole.roleArn,
    })

    const target = new agentcore.CfnGatewayTarget(this, 'ToolsTarget', {
      gatewayIdentifier: gateway.attrGatewayIdentifier,
      name: GATEWAY_TARGET_NAME,
      description: 'Cart tools (generated from the @kiosk/core tool registry)',
      credentialProviderConfigurations: [{ credentialProviderType: 'GATEWAY_IAM_ROLE' }],
      targetConfiguration: {
        mcp: { lambda: { lambdaArn: toolsFn.functionArn, toolSchema: { inlinePayload: toGatewayToolSchemas(kioskTools) } } },
      },
    })
    target.node.addDependency(gatewayRole)

    // ---------- Web runtime role (Amplify SSR compute) ----------
    const webRole = new iam.Role(this, 'WebComputeRole', {
      assumedBy: new iam.ServicePrincipal('amplify.amazonaws.com', {
        conditions: { StringEquals: { 'aws:SourceAccount': this.account } },
      }),
      description: 'Runtime permissions for the kiosk Next.js server on Amplify Hosting',
    })
    webRole.addToPolicy(new iam.PolicyStatement({ sid: 'Data', actions: itemActions, resources: [table.tableArn] }))
    const baseModelId = props.bedrockModelId.replace(/^(global|apac|us|eu|jp|au)\./, '')
    webRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'Model',
        actions: ['bedrock:InvokeModel', 'bedrock:InvokeModelWithResponseStream'],
        resources: [
          `arn:${this.partition}:bedrock:*::foundation-model/${baseModelId}*`,
          `arn:${this.partition}:bedrock:${this.region}:${this.account}:inference-profile/*${baseModelId}*`,
        ],
      }),
    )
    webRole.addToPolicy(
      new iam.PolicyStatement({ sid: 'Tools', actions: ['bedrock-agentcore:InvokeGateway'], resources: [gateway.attrGatewayArn] }),
    )
    // Transcribe streaming has no resource-level permissions.
    webRole.addToPolicy(new iam.PolicyStatement({ sid: 'Voice', actions: ['transcribe:StartStreamTranscription'], resources: ['*'] }))

    // ---------- Cost guardrails ----------
    if (props.budgetEmail) {
      this.addBudget(props, webRole)
    } else {
      Annotations.of(this).addWarningV2('kiosk:no-budget', 'No budgetEmail context: budget alerts and the AI kill switch are not deployed.')
    }

    // ---------- Outputs ----------
    const amplifyEnv = {
      KIOSK_REGION: this.region,
      KIOSK_STORE: 'dynamodb',
      KIOSK_TABLE_NAME: table.tableName,
      KIOSK_TOOL_EXECUTOR: 'gateway',
      KIOSK_GATEWAY_URL: gateway.attrGatewayUrl,
      KIOSK_GATEWAY_TARGET: GATEWAY_TARGET_NAME,
      KIOSK_AI: 'bedrock',
      BEDROCK_MODEL_ID: props.bedrockModelId,
      KIOSK_VOICE: 'transcribe',
      TRANSCRIBE_LANGUAGES: props.transcribeLanguages,
    }
    new CfnOutput(this, 'TableName', { value: table.tableName })
    new CfnOutput(this, 'GatewayUrl', { value: gateway.attrGatewayUrl })
    new CfnOutput(this, 'ToolsFunctionName', { value: toolsFn.functionName })
    new CfnOutput(this, 'AmplifyComputeRoleArn', { value: webRole.roleArn, description: 'Set as the SSR compute role of the Amplify app' })
    new CfnOutput(this, 'AmplifyEnvironment', {
      value: Stack.of(this).toJsonString(amplifyEnv),
      description: 'Environment variables for the Amplify app (see docs/deployment.md)',
    })
  }

  /**
   * Email alerts at 20/40/80% of the monthly limit. At 100% a budget action
   * attaches a Deny policy for Bedrock, Transcribe and the Gateway to the web
   * role: AI and voice switch off, tap-to-order keeps working.
   */
  private addBudget(props: KioskStackProps, webRole: iam.Role) {
    const subscriber = { subscriptionType: 'EMAIL', address: props.budgetEmail! }
    const budgetName = `kiosk-${props.stage}-monthly`
    const budget = new budgets.CfnBudget(this, 'Budget', {
      budget: {
        budgetName,
        budgetType: 'COST',
        timeUnit: 'MONTHLY',
        budgetLimit: { amount: props.budgetLimitUsd, unit: 'USD' },
      },
      notificationsWithSubscribers: [20, 40, 80].map((threshold) => ({
        notification: { notificationType: 'ACTUAL', comparisonOperator: 'GREATER_THAN', threshold, thresholdType: 'PERCENTAGE' },
        subscribers: [subscriber],
      })),
    })

    const killSwitch = new iam.ManagedPolicy(this, 'AiKillSwitchPolicy', {
      description: 'Attached automatically by the budget action to switch off paid AI services',
      statements: [
        new iam.PolicyStatement({
          effect: iam.Effect.DENY,
          actions: ['bedrock:*', 'transcribe:*', 'bedrock-agentcore:*'],
          resources: ['*'],
        }),
      ],
    })
    const budgetsRole = new iam.Role(this, 'BudgetActionRole', {
      assumedBy: new iam.ServicePrincipal('budgets.amazonaws.com'),
      description: 'Lets AWS Budgets attach the AI kill switch policy',
    })
    budgetsRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['iam:AttachRolePolicy', 'iam:DetachRolePolicy'],
        resources: [webRole.roleArn],
        conditions: { ArnEquals: { 'iam:PolicyARN': killSwitch.managedPolicyArn } },
      }),
    )
    const action = new budgets.CfnBudgetsAction(this, 'AiKillSwitch', {
      budgetName,
      actionType: 'APPLY_IAM_POLICY',
      actionThreshold: { type: 'PERCENTAGE', value: 100 },
      definition: { iamActionDefinition: { policyArn: killSwitch.managedPolicyArn, roles: [webRole.roleName] } },
      executionRoleArn: budgetsRole.roleArn,
      notificationType: 'ACTUAL',
      approvalModel: 'AUTOMATIC',
      subscribers: [{ type: 'EMAIL', address: props.budgetEmail! }],
    })
    action.node.addDependency(budget)
  }
}
