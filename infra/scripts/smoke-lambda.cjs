/**
 * Runs the synthesized tools Lambda bundle (cdk.out) against in-memory storage,
 * proving the exact artifact that gets deployed can load and serve a tool call.
 *   pnpm --filter @kiosk/infra smoke   (after `pnpm synth`)
 */
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'cdk.out', 'Kiosk-prod.template.json'), 'utf8'))
const fn = Object.values(manifest.Resources).find((r) => r.Type === 'AWS::Lambda::Function' && r.Properties.Description?.includes('tools'))
const assetPath = fn.Metadata['aws:asset:path']
// Copy outside the repo so Node treats the bundle as CommonJS, as Lambda does.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiosk-lambda-'))
fs.copyFileSync(path.join(__dirname, '..', 'cdk.out', assetPath, 'index.js'), path.join(dir, 'index.js'))

Object.assign(process.env, { KIOSK_STORE: 'memory', KIOSK_AI: 'disabled', KIOSK_VOICE: 'disabled' })
const { handler } = require(path.join(dir, 'index.js'))

handler(
  { sessionId: 'session_smoke_0123456789', items: [{ itemId: 'yumburger', quantity: 2 }] },
  { awsRequestId: 'smoke', clientContext: { custom: { bedrockAgentCoreToolName: 'kiosk-tools___add_to_cart' } } },
).then((outcome) => {
  if (!outcome.ok || outcome.output.cart.itemCount !== 2) {
    console.error('Lambda smoke test failed', JSON.stringify(outcome))
    process.exit(1)
  }
  console.log('Lambda bundle OK:', outcome.output.cart.total)
})
