import { captureTools } from '@/lib/mcp/tools/capture'
import { expenseTools } from '@/lib/mcp/tools/expenses'
import { lookupTools } from '@/lib/mcp/tools/lookup'
import { noteTools } from '@/lib/mcp/tools/notes'
import { plannerTools } from '@/lib/mcp/tools/planner'
import { taskTools } from '@/lib/mcp/tools/tasks'
import type { AnyTool } from '@/lib/mcp/tool'

/** Every tool the MCP endpoint exposes, in the order assistants see them. */
export const ALL_TOOLS: AnyTool[] = [
  ...plannerTools,
  ...taskTools,
  ...noteTools,
  ...captureTools,
  ...expenseTools,
  ...lookupTools,
]

/** Name of every tool the endpoint offers. */
export const TOOL_NAMES: ReadonlySet<string> = new Set(ALL_TOOLS.map((tool) => tool.name))

/** Names of the tools that change data and therefore need the write scope. */
export const WRITE_TOOL_NAMES: ReadonlySet<string> = new Set(
  ALL_TOOLS.filter((tool) => tool.access === 'write').map((tool) => tool.name)
)
