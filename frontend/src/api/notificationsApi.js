import { http } from './axios'

export const notificationsApi = {
  async list() {
    const { data } = await http.get('/notifications')
    return data
  },
  async markRead(id) {
    await http.post(`/notifications/${id}/read`)
  },
  async markAllRead() {
    await http.post('/notifications/read-all')
  },
}
