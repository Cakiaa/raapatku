import { describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { renderApp } from '@/test/renderApp'
import { API, asUser, server } from '@/test/server'
import { pesertaUser } from '@/test/fixtures'

const task = {
  id: 4, title: 'Kumpulkan soal PTS', description: null, meeting: { id: 9, code: 'RPT', title: 'Rapat PTS' }, decision: null,
  assignee: { id: 5, name: 'Ahmad Fauzi' }, priority: 'high', due_date: '2026-10-20', status: 'open', progress: 0,
  completion_evidence: null, completed_at: null, overdue: true, attachments: [], can: { manage: false, update_progress: true },
}

describe('Tindak lanjut', () => {
  it('peserta melihat tugasnya, tanda terlambat, dan memperbarui progres', async () => {
    let body
    server.use(
      asUser(pesertaUser),
      http.get(`${API}/api/v1/follow-ups`, () => HttpResponse.json({
        data: [task], meta: { current_page: 1, last_page: 1, total: 1, from: 1, to: 1, summary: { open: 1, in_progress: 0, done: 0, overdue: 1 } }, can_manage: false,
      })),
      http.put(`${API}/api/v1/follow-ups/4`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ message: 'Tugas diperbarui.', data: { ...task, ...body } })
      }),
    )
    renderApp('/follow-ups')
    const user = userEvent.setup()

    expect(await screen.findByText('Kumpulkan soal PTS')).toBeInTheDocument()
    expect(screen.getByLabelText('Terlambat')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Tugas baru/ })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Aksi untuk Kumpulkan soal PTS' }))
    await user.click(await screen.findByRole('menuitem', { name: /Perbarui progres/ }))
    await user.selectOptions(screen.getByLabelText('Status'), 'in_progress')
    await user.click(screen.getByRole('button', { name: 'Simpan progres' }))

    await waitFor(() => expect(body).toMatchObject({ status: 'in_progress' }))
  })
})
