import { http } from './axios'

/** Tautan rapat publik (satu untuk semua peserta): undangan, konfirmasi, dan absen mandiri tanpa login. */
export const meetingLinkApi = {
  show: (token) => http.get(`/public/meetings/${token}`, { skipAuthRedirect: true }).then((r) => r.data.data),
  status: (token, participantId) =>
    http.get(`/public/meetings/${token}/participants/${participantId}`, { skipAuthRedirect: true }).then((r) => r.data.data),
  confirm: (token, participantId, payload) =>
    http.post(`/public/meetings/${token}/participants/${participantId}/confirm`, payload, { skipAuthRedirect: true }).then((r) => r.data),
  checkIn: (token, participantId, code) =>
    http.post(`/public/meetings/${token}/participants/${participantId}/check-in`, { code: code || null }, { skipAuthRedirect: true }).then((r) => r.data),
}
