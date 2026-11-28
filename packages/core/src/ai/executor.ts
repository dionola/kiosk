import type { ToolContext, ToolOutcome, ToolServices } from './tools'
import { runTool } from './tools'

/**
 * Where tools run. The agent loop only knows this interface:
 *   - LocalToolExecutor: in-process (unit tests, local dev)
 *   - GatewayToolExecutor: AgentCore Gateway over MCP (deployed)
 */
export interface ToolExecutor {
  execute(name: string, input: unknown, ctx: ToolContext): Promise<ToolOutcome>
}

export class LocalToolExecutor implements ToolExecutor {
  constructor(private readonly services: ToolServices) {}

  execute(name: string, input: unknown, ctx: ToolContext): Promise<ToolOutcome> {
    return runTool(name, input, ctx, this.services)
  }
}
