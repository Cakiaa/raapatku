import { useQuery } from '@tanstack/react-query'
import { departmentsApi, positionsApi } from '@/api/masterApi'

export const useDepartments = (params = {}) =>
  useQuery({ queryKey: ['departments', params], queryFn: () => departmentsApi.list(params), staleTime: 5 * 60_000 })

export const usePositions = (params = {}) =>
  useQuery({ queryKey: ['positions', params], queryFn: () => positionsApi.list(params), staleTime: 5 * 60_000 })
