import { useQuery, keepPreviousData } from '@tanstack/react-query'
import { usersApi } from '@/api/usersApi'

/** Pilihan pengguna aktif. `positionId` = filter kategori (jabatan), menampilkan seluruh anggotanya. */
export function useUserOptions(q, enabled = true, positionId = '') {
  return useQuery({
    queryKey: ['user-options', q, positionId],
    queryFn: () => usersApi.options({ q: q || undefined, position_id: positionId || undefined }),
    placeholderData: keepPreviousData,
    enabled,
    staleTime: 60_000,
  })
}
