import { ensureCsrfCookie, http } from './axios'

export const authApi = {
  async login({ email, password, remember }) {
    await ensureCsrfCookie()
    const { data } = await http.post('/auth/login', { email, password, remember })
    return data.data
  },
  async me() {
    const { data } = await http.get('/auth/me', { skipAuthRedirect: true })
    return data.data
  },
  async logout() {
    await http.post('/auth/logout')
  },
}
