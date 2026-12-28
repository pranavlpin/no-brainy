'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '@/lib/api-client'
import type { ApiResponse } from '@/lib/types/api'
import type { McpConnectionsData } from '@/lib/types/mcp'

const MCP_CONNECTIONS_KEY = ['settings', 'mcp-connections'] as const
const REFRESH_MS = 30_000

/**
 * The connector address and the AI assistants connected to this account.
 * With `live`, the list refreshes every 30 seconds while the tab is visible,
 * so each connection's status stays current.
 */
export function useMcpConnections(options: { live?: boolean } = {}) {
  return useQuery({
    queryKey: MCP_CONNECTIONS_KEY,
    queryFn: async () => {
      const res = await apiClient<ApiResponse<McpConnectionsData>>('/api/settings/mcp-connections')
      return res.data
    },
    refetchInterval: options.live ? REFRESH_MS : false,
  })
}

/**
 * Disconnect an assistant. It is shown as disconnected at once, and as it was
 * before if the request fails.
 */
export function useRevokeMcpConnection() {
  const queryClient = useQueryClient()
  return useMutation<
    ApiResponse<{ id: string }>,
    unknown,
    string,
    { previous?: McpConnectionsData }
  >({
    mutationFn: (id) =>
      apiClient<ApiResponse<{ id: string }>>(`/api/settings/mcp-connections/${id}`, {
        method: 'DELETE',
      }),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: MCP_CONNECTIONS_KEY })
      const previous = queryClient.getQueryData<McpConnectionsData>(MCP_CONNECTIONS_KEY)
      if (previous) {
        const now = new Date().toISOString()
        queryClient.setQueryData<McpConnectionsData>(MCP_CONNECTIONS_KEY, {
          ...previous,
          connections: previous.connections.map((connection) =>
            connection.id === id
              ? { ...connection, status: 'disconnected', revokedAt: now, disconnectedAt: now }
              : connection
          ),
        })
      }
      return { previous }
    },
    onError: (_error, _id, context) => {
      if (context?.previous) queryClient.setQueryData(MCP_CONNECTIONS_KEY, context.previous)
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: MCP_CONNECTIONS_KEY }),
  })
}
