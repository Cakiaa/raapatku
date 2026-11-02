import { http } from './axios'

export const reportsApi = {
  meetings: (params) => http.get('/reports/meetings', { params }).then((r) => r.data.data),
  attendance: (params) => http.get('/reports/attendance', { params }).then((r) => r.data.data),
  followUps: (params) => http.get('/reports/follow-ups', { params }).then((r) => r.data.data),
}
