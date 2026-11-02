import { createContext, useCallback, useContext, useEffect, useMemo } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { authApi } from '@/api/authApi'
import { AUTH_EXPIRED_EVENT } from '@/api/axios'

const AuthContext = createContext(null)
export const ME_KEY = ['auth', 'me']

/**
 * Status login diambil dari server (GET /auth/me). Role & permission di sini HANYA untuk
 * menyesuaikan tampilan — setiap aksi tetap diotorisasi ulang oleh backend.
 */
export function AuthProvider({ children }) {
  const queryClient = useQueryClient()

  const meQuery = useQuery({
    queryKey: ME_KEY,
    queryFn: async () => {
      try {
        return await authApi.me()
      } catch (error) {
        if (error?.response?.status === 401) return null
        throw error
      }
    },
    staleTime: 5 * 60_000,
    retry: false,
  })

  useEffect(() => {
    const onExpired = () => {
      queryClient.setQueryData(ME_KEY, null)
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' })
    }
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired)
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired)
  }, [queryClient])

  const loginMutation = useMutation({
    mutationFn: authApi.login,
    onSuccess: (user) => {
      queryClient.clear()
      queryClient.setQueryData(ME_KEY, user)
    },
  })

  const logoutMutation = useMutation({
    mutationFn: authApi.logout,
    onSettled: () => {
      queryClient.clear()
      queryClient.setQueryData(ME_KEY, null)
    },
  })

  const user = meQuery.data ?? null

  const hasPermission = useCallback((perm) => Boolean(user?.permissions?.includes(perm)), [user])
  const hasRole = useCallback(
    (...roles) => Boolean(user?.roles?.some((r) => roles.includes(r.name))),
    [user],
  )

  const value = useMemo(
    () => ({
      user,
      isLoading: meQuery.isPending,
      isError: meQuery.isError,
      refetch: meQuery.refetch,
      isAuthenticated: Boolean(user),
      hasPermission,
      hasRole,
      login: loginMutation.mutateAsync,
      isLoggingIn: loginMutation.isPending,
      logout: logoutMutation.mutateAsync,
      isLoggingOut: logoutMutation.isPending,
    }),
    [user, meQuery.isPending, meQuery.isError, meQuery.refetch, hasPermission, hasRole, loginMutation, logoutMutation],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth harus dipakai di dalam <AuthProvider>')
  return ctx
}

/** Halaman awal sesuai izin: dashboard untuk Admin/Pimpinan, beranda untuk lainnya. */
export function homePathFor(user) {
  return user?.permissions?.includes('dashboard.view') ? '/dashboard' : '/beranda'
}
