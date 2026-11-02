import { http } from './axios'

export const attendanceApi = {
  sheet: (meetingId) => http.get(`/meetings/${meetingId}/attendance-sheet`).then((r) => r.data.data),
  forMeeting: (meetingId) => http.get(`/meetings/${meetingId}/attendance`).then((r) => r.data.data),
  correct: (meetingId, participantId, payload) =>
    http.post(`/meetings/${meetingId}/attendance/${participantId}/correction`, payload).then((r) => r.data),
}
