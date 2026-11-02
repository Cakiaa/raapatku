import { http } from './axios'

export const dashboardApi = {
  async get() {
    const { data } = await http.get('/dashboard')
    return data.data
  },
}
