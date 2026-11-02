import axios from 'axios'

/**
 * Axios instance terpusat.
 * - withCredentials: cookie sesi Sanctum (HttpOnly) ikut terkirim. Tidak ada token di localStorage.
 * - withXSRFToken: header X-XSRF-TOKEN dari cookie XSRF-TOKEN, juga untuk origin berbeda.
 */
// Kosong = origin yang sama dengan halaman (proxy Vite / nginx). Isi hanya bila API di domain lain.
export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '')

export const http = axios.create({
  baseURL: `${API_BASE_URL}/api/v1`,
  withCredentials: true,
  withXSRFToken: true,
  headers: {
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  },
  timeout: 20_000,
})

/** Meminta cookie XSRF-TOKEN sebelum request yang mengubah data pertama kali (login). */
export function ensureCsrfCookie() {
  return axios.get(`${API_BASE_URL}/sanctum/csrf-cookie`, { withCredentials: true, withXSRFToken: true })
}

export const AUTH_EXPIRED_EVENT = 'rapatku:auth-expired'

http.interceptors.response.use(
  (response) => response,
  async (error) => {
    const { response, config } = error

    // Token CSRF kedaluwarsa: ambil ulang sekali lalu ulangi request.
    if (response?.status === 419 && config && !config.__csrfRetried) {
      config.__csrfRetried = true
      await ensureCsrfCookie()
      return http(config)
    }

    // Sesi berakhir di server: beri tahu AuthContext (kecuali saat memeriksa sesi itu sendiri).
    if (response?.status === 401 && !config?.skipAuthRedirect) {
      window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT))
    }

    return Promise.reject(error)
  },
)

/** Ambil pesan error yang ramah dari format { message, code, errors } backend. */
export function errorMessage(error, fallback = 'Terjadi kesalahan. Coba lagi.') {
  if (!error) return fallback
  if (error.code === 'ECONNABORTED') return 'Server terlalu lama merespons. Periksa koneksi lalu coba lagi.'
  if (!error.response) return 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda.'
  return error.response.data?.message || fallback
}

/** Pasangkan error validasi backend (422) ke field React Hook Form. */
export function applyServerErrors(error, setError) {
  const errors = error?.response?.data?.errors
  if (!errors) return false
  Object.entries(errors).forEach(([field, messages]) => {
    setError(field, { type: 'server', message: Array.isArray(messages) ? messages[0] : String(messages) })
  })
  return true
}
