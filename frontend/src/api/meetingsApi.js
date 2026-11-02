import { http } from './axios'

export const meetingsApi = {
  list: (params) => http.get('/meetings', { params }).then((r) => r.data),
  calendar: (params) => http.get('/meetings/calendar', { params }).then((r) => r.data.data),
  get: (id) => http.get(`/meetings/${id}`).then((r) => r.data.data),
  create: (payload) => http.post('/meetings', payload).then((r) => r.data),
  update: (id, payload) => http.put(`/meetings/${id}`, payload).then((r) => r.data),
  remove: (id) => http.delete(`/meetings/${id}`).then((r) => r.data),
  cancel: (id, reason) => http.post(`/meetings/${id}/cancel`, { reason }).then((r) => r.data),
  setStatus: (id, status) => http.post(`/meetings/${id}/status`, { status }).then((r) => r.data),
  conflicts: (params) => http.get('/meetings/conflicts', { params }).then((r) => r.data.data),
  uploadAttachment: (id, file) => {
    const form = new FormData()
    form.append('file', file)
    return http.post(`/meetings/${id}/attachments`, form).then((r) => r.data)
  },
  removeAttachment: (id, attachmentId) => http.delete(`/meetings/${id}/attachments/${attachmentId}`).then((r) => r.data),
  confirm: (id, status, note) => http.post(`/meetings/${id}/confirm`, { status, note }).then((r) => r.data),
  checkIn: (id) => http.post(`/meetings/${id}/check-in`).then((r) => r.data),
}
