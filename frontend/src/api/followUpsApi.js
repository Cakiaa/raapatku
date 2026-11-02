import { http } from './axios'

export const followUpsApi = {
  list: (params) => http.get('/follow-ups', { params }).then((r) => r.data),
  create: (payload) => http.post('/follow-ups', payload).then((r) => r.data),
  update: (id, payload) => http.put(`/follow-ups/${id}`, payload).then((r) => r.data),
  remove: (id) => http.delete(`/follow-ups/${id}`).then((r) => r.data),
  uploadEvidence: (id, file) => {
    const form = new FormData()
    form.append('file', file)
    return http.post(`/follow-ups/${id}/evidence`, form).then((r) => r.data)
  },
  decisions: (meetingId) => http.get(`/meetings/${meetingId}/decisions`).then((r) => r.data.data),
}
