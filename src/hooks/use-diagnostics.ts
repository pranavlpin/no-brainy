'use client'

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
} from '@tanstack/react-query'
import { apiClient } from '@/lib/api-client'
import type { ApiResponse } from '@/lib/types/api'
import type {
  CrashReportDetail,
  CrashSource,
  CrashState,
  CrashesData,
  DiagnosticsAccess,
  DiagnosticsRange,
  PerformanceData,
  VitalName,
} from '@/lib/types/diagnostics'

const DIAGNOSTICS_KEY = ['diagnostics'] as const
const CRASHES_KEY = ['diagnostics', 'crashes'] as const
const REFRESH_MS = 60_000

/** Which crash groups a list shows. */
export interface CrashFilters {
  range: DiagnosticsRange
  source: CrashSource | 'all'
  state: CrashState | 'all'
}

/** Whether this account may open site diagnostics, and how many crash groups are open. */
export function useDiagnosticsAccess() {
  return useQuery({
    queryKey: ['diagnostics', 'access'] as const,
    queryFn: async () => {
      const res = await apiClient<ApiResponse<DiagnosticsAccess>>('/api/diagnostics/access')
      return res.data
    },
    retry: false,
  })
}

/**
 * Site-wide performance for a period, with the trend of one metric. Refreshes
 * every minute, and keeps showing the previous numbers while a newly chosen
 * range or metric loads.
 */
export function usePerformance(range: DiagnosticsRange, metric: VitalName) {
  return useQuery({
    queryKey: ['diagnostics', 'performance', range, metric] as const,
    queryFn: async () => {
      const res = await apiClient<ApiResponse<PerformanceData>>(
        `/api/diagnostics/performance?range=${range}&metric=${metric}`
      )
      return res.data
    },
    placeholderData: keepPreviousData,
    refetchInterval: REFRESH_MS,
  })
}

/** Crash groups for a period, filtered by where they happened and by state. */
export function useCrashes(filters: CrashFilters) {
  return useQuery({
    queryKey: [...CRASHES_KEY, filters] as const,
    queryFn: async () => {
      const params = new URLSearchParams({ range: filters.range })
      if (filters.source !== 'all') params.set('source', filters.source)
      if (filters.state !== 'all') params.set('state', filters.state)
      const res = await apiClient<ApiResponse<CrashesData>>(`/api/diagnostics/crashes?${params}`)
      return res.data
    },
    placeholderData: keepPreviousData,
    refetchInterval: REFRESH_MS,
  })
}

/** One crash report in full. Loads only once an id is given. */
export function useCrashReport(id: string | null) {
  return useQuery({
    queryKey: ['diagnostics', 'crash', id] as const,
    queryFn: async () => {
      const res = await apiClient<ApiResponse<CrashReportDetail>>(`/api/diagnostics/crashes/${id}`)
      return res.data
    },
    enabled: id !== null,
    staleTime: 5 * 60_000,
  })
}

type Snapshot = [QueryKey, CrashesData | undefined][]

/**
 * Mark a crash group resolved, or reopen it. Every loaded list changes at
 * once (the group leaves a list whose state filter it no longer matches) and
 * goes back to how it was if the request fails.
 */
export function useResolveCrashGroup() {
  const queryClient = useQueryClient()
  return useMutation<unknown, unknown, { fingerprint: string; resolved: boolean }, Snapshot>({
    mutationFn: ({ fingerprint, resolved }) =>
      apiClient('/api/diagnostics/crashes', {
        method: 'PATCH',
        body: JSON.stringify({ fingerprint, resolved }),
      }),
    onMutate: async ({ fingerprint, resolved }) => {
      await queryClient.cancelQueries({ queryKey: CRASHES_KEY })
      const snapshot = queryClient.getQueriesData<CrashesData>({ queryKey: CRASHES_KEY })
      for (const [key, data] of snapshot) {
        const group = data?.groups.find((entry) => entry.fingerprint === fingerprint)
        if (!data || !group || group.resolved === resolved) continue
        const { state } = key[2] as CrashFilters
        const stillListed = state === 'all' || (state === 'resolved') === resolved
        queryClient.setQueryData<CrashesData>(key, {
          ...data,
          open: data.open + (resolved ? -1 : 1),
          resolved: data.resolved + (resolved ? 1 : -1),
          groups: stillListed
            ? data.groups.map((entry) =>
                entry.fingerprint === fingerprint ? { ...entry, resolved } : entry
              )
            : data.groups.filter((entry) => entry.fingerprint !== fingerprint),
        })
      }
      return snapshot
    },
    onError: (_error, _input, snapshot) => {
      for (const [key, data] of snapshot ?? []) queryClient.setQueryData(key, data)
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: DIAGNOSTICS_KEY }),
  })
}

/** Delete every crash report. */
export function useClearCrashes() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () =>
      apiClient<ApiResponse<{ deleted: number }>>('/api/diagnostics/crashes', {
        method: 'DELETE',
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: DIAGNOSTICS_KEY }),
  })
}
