import { describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { renderApp } from '@/test/renderApp'
import { API, asUser, server } from '@/test/server'
import { adminUser } from '@/test/fixtures'

const leader = { ...adminUser, id: 2, name: 'Dra. Siti', roles: [{ name: 'pimpinan', display_name: 'Pimpinan' }], permissions: ['meetings.view_assigned', 'minutes.view', 'minutes.approve', 'dashboard.view'] }

function minute(overrides = {}) {
  return {
    id: 3, status: 'draft', version: 1, discussion_summary: 'Awal', issues: '', proposals: '', conclusion: '', attendance_notes: '',
    decisions: [], action_items: [], attendance: { present: [{ name: 'Ahmad', status: 'present', status_label: 'Hadir' }], absent: [] },
    minute_taker: 'Rina', updated_at: '2026-10-22T03:00:00+00:00', revision_note: null,
    meeting: { id: 9, code: 'RPT-202610-0009', title: 'Rapat PTS', agenda: 'Evaluasi', start_at: '2026-10-20T02:00:00+00:00', end_at: '2026-10-20T04:00:00+00:00', timezone: 'Asia/Jakarta', leader: 'Dra. Siti', status: 'completed' },
    can: { edit: true, submit: true, approve: false, request_revision: false, publish: false, view_revisions: true, export: true },
    ...overrides,
  }
}

describe('Notulensi', () => {
  it('autosave mengirim isi dan lock versi', async () => {
    const bodies = []
    server.use(
      asUser(adminUser),
      http.get(`${API}/api/v1/meetings/9/minutes`, () => HttpResponse.json({ data: minute() })),
      http.put(`${API}/api/v1/minutes/3`, async ({ request }) => {
        const b = await request.json()
        bodies.push(b)
        return HttpResponse.json({ message: 'Tersimpan.', data: minute({ discussion_summary: b.discussion_summary, updated_at: '2026-10-22T03:05:00+00:00' }) })
      }),
    )
    renderApp('/meetings/9/minutes')
    const user = userEvent.setup()

    const field = await screen.findByLabelText('Ringkasan pembahasan')
    await user.type(field, ' tambahan')

    await waitFor(() => expect(bodies.length).toBe(1), { timeout: 4000 })
    expect(bodies[0]).toMatchObject({ discussion_summary: 'Awal tambahan', lock: '2026-10-22T03:00:00+00:00' })
    expect(await screen.findByText(/Tersimpan/)).toBeInTheDocument()
  })

  it('konflik penyimpanan menawarkan muat ulang', async () => {
    server.use(
      asUser(adminUser),
      http.get(`${API}/api/v1/meetings/9/minutes`, () => HttpResponse.json({ data: minute() })),
      http.put(`${API}/api/v1/minutes/3`, () => HttpResponse.json({ message: 'Notulensi baru saja diubah di perangkat atau oleh pengguna lain.', code: 'conflict' }, { status: 409 })),
    )
    renderApp('/meetings/9/minutes')
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Kesimpulan'), 'x')

    expect(await screen.findByRole('button', { name: 'Muat versi terbaru' }, { timeout: 4000 })).toBeInTheDocument()
  })

  it('pimpinan meminta revisi dengan catatan', async () => {
    let note
    server.use(
      asUser(leader),
      http.get(`${API}/api/v1/meetings/9/minutes`, () => HttpResponse.json({
        data: minute({ status: 'pending_approval', can: { edit: false, submit: false, approve: true, request_revision: true, publish: false, view_revisions: true } }),
      })),
      http.post(`${API}/api/v1/minutes/3/request-revision`, async ({ request }) => {
        note = (await request.json()).note
        return HttpResponse.json({ message: 'Permintaan revisi dikirim ke notulis.', data: minute({ status: 'revision_required', revision_note: note, can: { edit: false } }) })
      }),
    )
    renderApp('/meetings/9/minutes')
    const user = userEvent.setup()

    expect(await screen.findByText('Notulensi hanya dapat dibaca pada status ini.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Minta revisi/ }))
    await user.click(screen.getByRole('button', { name: 'Kirim permintaan revisi' }))
    expect(await screen.findByText('Tuliskan alasan minimal 5 karakter.')).toBeInTheDocument()

    await user.type(screen.getByLabelText('Catatan revisi'), 'Lengkapi daftar soal')
    await user.click(screen.getByRole('button', { name: 'Kirim permintaan revisi' }))

    expect(await screen.findByText('Pimpinan meminta revisi')).toBeInTheDocument()
    expect(note).toBe('Lengkapi daftar soal')
  })

  it('notulensi belum dibuat menawarkan template', async () => {
    server.use(
      asUser(adminUser),
      http.get(`${API}/api/v1/meetings/9/minutes`, () => HttpResponse.json({
        data: null, can_create: true, message: 'Notulensi belum dibuat.', templates: [{ value: 'umum', label: 'Umum' }, { value: 'rapat_guru', label: 'Rapat Dewan Guru' }],
      })),
    )
    renderApp('/meetings/9/minutes')
    expect(await screen.findByText('Notulensi belum dibuat.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mulai menulis notulensi' })).toBeInTheDocument()
  })
})
