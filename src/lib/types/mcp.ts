/** One AI assistant connected to the user's workspace through the MCP endpoint. */
export interface McpConnection {
  id: string
  /** Name the assistant registered with, such as "Claude". */
  clientName: string
  /** False for a read-only connection. */
  canWrite: boolean
  createdAt: string
  lastUsedAt: string | null
}

/** Payload of `GET /api/settings/mcp-connections`. */
export interface McpConnectionsData {
  /** The connector address to paste into an assistant. */
  url: string
  connections: McpConnection[]
}
