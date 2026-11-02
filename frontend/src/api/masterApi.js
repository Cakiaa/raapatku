import { http } from './axios'

const resource = (path) => ({
  list: (params) => http.get(`/${path}`, { params }).then((r) => r.data.data),
  create: (payload) => http.post(`/${path}`, payload).then((r) => r.data),
  update: (id, payload) => http.put(`/${path}/${id}`, payload).then((r) => r.data),
  remove: (id) => http.delete(`/${path}/${id}`).then((r) => r.data),
})

export const departmentsApi = resource('departments')
export const positionsApi = resource('positions')
