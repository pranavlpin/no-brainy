'use client'

import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { apiClient } from '@/lib/api-client'
import type { ApiResponse } from '@/lib/types/api'
import type { McpUsageData, McpUsageRange } from '@/lib/types/mcp'

const REFRESH_MS = 30_000

/**
 * How the user's AI assistants have used NoBrainy over the last `days` days.
 * Refreshes every 30 seconds while the tab is visible, and keeps showing the
 * previous range until a newly chosen one has loaded.
 */
export function useMcpUsage(days: McpUsageRange) {
  return useQuery({
    queryKey: ['settings', 'mcp-usage', days] as const,
    queryFn: async () => {
      const res = await apiClient<ApiResponse<McpUsageData>>(`/api/settings/mcp-usage?days=${days}`)
      return res.data
    },
    placeholderData: keepPreviousData,
    refetchInterval: REFRESH_MS,
  })
}
