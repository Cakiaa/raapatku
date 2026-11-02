import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { homePathFor, useAuth } from '@/contexts/AuthContext'
import { FullPageLoader } from '@/components/ui/full-page-loader'
import { ErrorState } from '@/components/ui/states'
import ForbiddenPage from '@/pages/errors/ForbiddenPage'

/** Hanya untuk pengguna yang sudah login. Menyimpan tujuan agar bisa kembali setelah login. */
export function RequireAuth() {
  const { isAuthenticated, isLoading, isError, refetch } = useAuth()
  const location = useLocation()

  if (isLoading) return <FullPageLoader label="Memeriksa sesi…" />
  if (isError) {
    return (
      <div className="grid min-h-dvh place-items-center p-6">
        <ErrorState title="Tidak dapat memeriksa sesi" onRetry={refetch} />
      </div>
    )
  }
  if (!isAuthenticated) {
    const redirect = encodeURIComponent(location.pathname + location.search)
    return <Navigate to={`/login?redirect=${redirect}`} replace />
  }
  return <Outlet />
}

/** Membatasi tampilan halaman berdasarkan permission. Backend tetap menolak dengan 403. */
export function RequirePermission({ permission, children }) {
  const { hasPermission } = useAuth()
  if (!hasPermission(permission)) return <ForbiddenPage />
  return children ?? <Outlet />
}

/**
 * Halaman tamu (login). Begitu sesi ada — termasuk sesaat setelah login berhasil —
 * pengguna diarahkan ke ?redirect= (jika aman) atau halaman awal sesuai perannya.
 */
export function GuestOnly() {
  const { isAuthenticated, isLoading, user } = useAuth()
  const location = useLocation()
  if (isLoading) return <FullPageLoader label="Memuat…" />
  if (isAuthenticated) {
    const target = safeRedirect(new URLSearchParams(location.search).get('redirect'))
    return <Navigate to={target ?? homePathFor(user)} replace />
  }
  return <Outlet />
}

export function HomeRedirect() {
  const { user } = useAuth()
  return <Navigate to={homePathFor(user)} replace />
}

/** Hanya izinkan redirect internal (cegah open redirect ke situs lain). */
export function safeRedirect(value) {
  if (!value) return null
  try {
    const decoded = decodeURIComponent(value)
    return decoded.startsWith('/') && !decoded.startsWith('//') ? decoded : null
  } catch {
    return null
  }
}
