import { http } from './axios'

export const minutesApi = {
  list: (params) => http.get('/minutes', { params }).then((r) => r.data),
  forMeeting: (meetingId) => http.get(`/meetings/${meetingId}/minutes`).then((r) => r.data),
  create: (meetingId, template) => http.post(`/meetings/${meetingId}/minutes`, { template }).then((r) => r.data),
  update: (id, payload) => http.put(`/minutes/${id}`, payload).then((r) => r.data),
  submit: (id) => http.post(`/minutes/${id}/submit`).then((r) => r.data),
  approve: (id) => http.post(`/minutes/${id}/approve`).then((r) => r.data),
  requestRevision: (id, note) => http.post(`/minutes/${id}/request-revision`, { note }).then((r) => r.data),
  publish: (id) => http.post(`/minutes/${id}/publish`).then((r) => r.data),
  revisions: (id) => http.get(`/minutes/${id}/revisions`).then((r) => r.data.data),
}
