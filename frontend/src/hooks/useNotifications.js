import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { notificationsApi } from '@/api/notificationsApi'

const KEY = ['notifications']

export function useNotifications() {
  return useQuery({ queryKey: KEY, queryFn: notificationsApi.list, refetchInterval: 60_000 })
}

export function useMarkNotificationRead() {
  const qc = useQueryClient()
  return useMutation({ mutationFn: notificationsApi.markRead, onSuccess: () => qc.invalidateQueries({ queryKey: KEY }) })
}

export function useMarkAllNotificationsRead() {
  const qc = useQueryClient()
  return useMutation({ mutationFn: notificationsApi.markAllRead, onSuccess: () => qc.invalidateQueries({ queryKey: KEY }) })
}
