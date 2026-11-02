import { useQuery } from '@tanstack/react-query'
import { dashboardApi } from '@/api/dashboardApi'

export function useDashboard() {
  return useQuery({ queryKey: ['dashboard'], queryFn: dashboardApi.get, refetchInterval: 2 * 60_000 })
}
