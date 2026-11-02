import { http } from './axios'

export const usersApi = {
  list: (params) => http.get('/users', { params }).then((r) => r.data),
  get: (id) => http.get(`/users/${id}`).then((r) => r.data.data),
  create: (payload) => http.post('/users', payload).then((r) => r.data),
  update: (id, payload) => http.put(`/users/${id}`, payload).then((r) => r.data),
  setActive: (id, isActive) => http.patch(`/users/${id}/active`, { is_active: isActive }).then((r) => r.data),
  resetPassword: (id) => http.post(`/users/${id}/reset-password`).then((r) => r.data.data),
  addGuest: (payload) => http.post('/users/guests', payload).then((r) => r.data),
  options: (params) => http.get('/users/options', { params }).then((r) => r.data.data),
  /** Impor peserta dari Excel/CSV dengan satu kata sandi awal untuk semua akun. */
  importFile: (file, password) => {
    const form = new FormData()
    form.append('file', file)
    form.append('password', password)
    return http.post('/users/import', form).then((r) => r.data)
  },
}
