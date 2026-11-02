import { useQuery, useQueryClient } from '@tanstack/react-query'
import { meetingsApi } from '@/api/meetingsApi'

export function useMeeting(id) {
  return useQuery({ queryKey: ['meeting', String(id)], queryFn: () => meetingsApi.get(id), enabled: Boolean(id) })
}

/** Segarkan semua data yang bergantung pada satu rapat. */
export function useInvalidateMeeting() {
  const qc = useQueryClient()
  return (id) => {
    qc.invalidateQueries({ queryKey: ['meeting', String(id)] })
    qc.invalidateQueries({ queryKey: ['meeting-attendance', String(id)] })
    qc.invalidateQueries({ queryKey: ['meetings'] })
    qc.invalidateQueries({ queryKey: ['dashboard'] })
  }
}
