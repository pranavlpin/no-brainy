/**
 * Where a connection stands: used in the last five minutes, usable, usable
 * but never called, or no longer usable (revoked, or its sign-in lapsed).
 */
export type McpConnectionStatus = 'active' | 'connected' | 'never_used' | 'disconnected'

/** One AI assistant connected to the user's workspace through the MCP endpoint. */
export interface McpConnection {
  id: string
  /** Name the assistant registered with, such as "Claude". */
  clientName: string
  /** False for a read-only connection. */
  canWrite: boolean
  createdAt: string
  lastUsedAt: string | null
  status: McpConnectionStatus
  /** When the owner disconnected it. Null while connected, and when its sign-in simply lapsed. */
  revokedAt: string | null
  /** When it stopped being usable, for either reason. Null while connected. */
  disconnectedAt: string | null
  /** Tool calls it made in the last 30 days. */
  calls30d: number
}

/** Payload of `GET /api/settings/mcp-connections`. */
export interface McpConnectionsData {
  /** The connector address to paste into an assistant. */
  url: string
  connections: McpConnection[]
}

/**
 * Why a tool call failed: input the tool does not accept, a request the tool
 * turned down, a connection without the access it needs, or a fault in NoBrainy.
 */
export type McpToolErrorKind = 'validation' | 'refused' | 'scope' | 'internal'

/** The lengths of history the usage page offers, in days. */
export type McpUsageRange = 7 | 30 | 90

/** Headline numbers for one period. Rates and timings are null when there were no calls. */
export interface McpUsageTotals {
  calls: number
  failures: number
  /** Percentage of calls that did not fail, to one decimal. */
  successRate: number | null
  medianMs: number | null
  p95Ms: number | null
}

/**
 * Change against the previous period: a percentage for counts and timings,
 * percentage points for the success rate. Null when there is nothing to compare with.
 */
export interface McpUsageChange {
  calls: number | null
  successRate: number | null
  medianMs: number | null
  p95Ms: number | null
}

/** Calls on one calendar day in the user's timezone. */
export interface McpUsageDay {
  date: string
  calls: number
  failures: number
}

export interface McpUsageTool {
  tool: string
  calls: number
  failures: number
  medianMs: number | null
}

export interface McpUsageConnection {
  id: string
  clientName: string
  calls: number
  failures: number
  lastCallAt: string | null
}

/** One recorded tool call. What was sent and returned is never recorded. */
export interface McpUsageCall {
  id: string
  at: string
  connectionId: string
  clientName: string
  tool: string
  ok: boolean
  errorKind: McpToolErrorKind | null
  durationMs: number
}

/** Payload of `GET /api/settings/mcp-usage`. */
export interface McpUsageData {
  days: McpUsageRange
  totals: McpUsageTotals
  previous: McpUsageTotals
  change: McpUsageChange
  byDay: McpUsageDay[]
  /** Most used first. */
  byTool: McpUsageTool[]
  /** Most used first. */
  byConnection: McpUsageConnection[]
  /** Newest first, at most 50. */
  recent: McpUsageCall[]
}
