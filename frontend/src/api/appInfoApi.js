import { http } from './axios'

export const appInfoApi = {
  async get() {
    const { data } = await http.get('/app-info', { skipAuthRedirect: true })
    return data.data
  },
}
