import { useQuery } from '@tanstack/react-query'
import { referencesApi } from '@/api/referencesApi'

/** Label & opsi enum dari backend (sumber tunggal). */
export function useReferences() {
  return useQuery({ queryKey: ['references'], queryFn: referencesApi.get, staleTime: Infinity })
}

export function labelFrom(options, value) {
  return options?.find((o) => o.value === value)?.label ?? value
}
