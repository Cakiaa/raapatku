import { z } from 'zod'

const time = z.string().regex(/^\d{2}:\d{2}$/, 'Format jam HH:MM.')

/**
 * Validasi sisi klien. Aturan yang sama ditegakkan ulang oleh backend (meeting-request.js),
 * termasuk "tidak boleh di masa lalu" yang dihitung dengan jam server.
 */
export const meetingSchema = z
  .object({
    title: z.string().trim().min(1, 'Judul wajib diisi.').max(255),
    category: z.string().min(1, 'Pilih kategori.'),
    agenda: z.string().trim().min(1, 'Agenda wajib diisi.').max(5000),
    description: z.string().max(5000).optional(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pilih tanggal.'),
    start_time: time,
    end_time: time,
    timezone: z.string().min(1),
    type: z.enum(['online', 'offline', 'hybrid'], { error: 'Pilih jenis rapat.' }),
    online_platform: z.string().optional(),
    online_link: z.string().trim().optional(),
    room: z.string().trim().optional(),
    leader_id: z.coerce.number({ error: 'Pilih pimpinan rapat.' }).int().positive('Pilih pimpinan rapat.'),
    moderator_id: z.coerce.number().int().optional().nullable(),
    minute_taker_id: z.coerce.number().int().optional().nullable(),
    required_participant_ids: z.array(z.number()),
    optional_participant_ids: z.array(z.number()),
    notes: z.string().max(5000).optional(),
    letter_number: z.string().trim().max(100, 'Maksimal 100 karakter.').optional(),
    letter_nature: z.enum(['biasa', 'penting', 'segera', 'rahasia']).optional(),
    letter_attachment: z.string().trim().max(100, 'Maksimal 100 karakter.').optional(),
  })
  .superRefine((v, ctx) => {
    if (v.start_time && v.end_time && v.end_time <= v.start_time) {
      ctx.addIssue({ code: 'custom', path: ['end_time'], message: 'Jam selesai harus setelah jam mulai.' })
    }
    if (v.type !== 'offline') {
      if (!v.online_link) ctx.addIssue({ code: 'custom', path: ['online_link'], message: 'Link rapat wajib untuk rapat online/hybrid.' })
      else if (!/^https?:\/\/\S+\.\S+/.test(v.online_link))
        ctx.addIssue({ code: 'custom', path: ['online_link'], message: 'Link harus diawali https://' })
    }
    if (v.type !== 'online' && !v.room) {
      ctx.addIssue({ code: 'custom', path: ['room'], message: 'Ruangan wajib untuk rapat tatap muka/hybrid.' })
    }
    const both = (v.required_participant_ids ?? []).filter((id) => (v.optional_participant_ids ?? []).includes(id))
    if (both.length) {
      ctx.addIssue({ code: 'custom', path: ['optional_participant_ids'], message: 'Peserta tidak boleh sekaligus wajib dan opsional.' })
    }
  }, { when: () => true }) // jalankan aturan lintas-field walau field lain masih kosong, agar semua error tampil sekaligus

/** Input <datetime-local> memakai "YYYY-MM-DDTHH:MM"; API memakai "YYYY-MM-DD HH:MM". */
export const toApiDateTime = (v) => (v ? v.replace('T', ' ') : '')
export const toInputDateTime = (v) => (v ? v.replace(' ', 'T') : '')

export function toMeetingPayload(values, extra = {}) {
  return {
    ...values,
    description: values.description || null,
    online_platform: values.online_platform || null,
    online_link: values.online_link || null,
    // Isian Lokasi, batas konfirmasi, jendela absensi & toleransi terlambat tidak lagi ada di formulir:
    // backend memakai nilai otomatis (absensi 30 menit sebelum mulai s.d. selesai, toleransi 15 menit).
    location: null,
    room: values.room || null,
    moderator_id: values.moderator_id || null,
    minute_taker_id: values.minute_taker_id || null,
    notes: values.notes || null,
    letter_number: values.letter_number || null,
    letter_nature: values.letter_nature || 'biasa',
    letter_attachment: values.letter_attachment || null,
    ...extra,
  }
}
