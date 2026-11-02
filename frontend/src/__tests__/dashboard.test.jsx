import { describe, expect, it } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { renderApp } from '@/test/renderApp'
import { API, asUser, server } from '@/test/server'
import { adminUser, dashboard } from '@/test/fixtures'

describe('Dashboard', () => {
  it('menampilkan skeleton lalu angka dari API', async () => {
    server.use(asUser(adminUser), http.get(`${API}/api/v1/dashboard`, () => HttpResponse.json({ data: dashboard })))
    renderApp('/dashboard')

    expect(await screen.findByRole('status', { name: /Memuat (halaman|dashboard)/ })).toBeInTheDocument()

    const rapat = await screen.findByRole('region', { name: 'Rapat' })
    expect(within(rapat).getByText('12')).toBeInTheDocument()
    const tindakan = screen.getByRole('region', { name: 'Perlu tindakan' })
    expect(within(tindakan).getByText('3')).toBeInTheDocument()

    expect(screen.getByText('Rapat Evaluasi Tengah Semester')).toBeInTheDocument()
    expect(screen.getByText('Rapat Persiapan PTS')).toBeInTheDocument()
    // Undangan WhatsApp dinonaktifkan: kartu statusnya tidak ditampilkan lagi.
    expect(screen.queryByText('Status undangan WhatsApp')).not.toBeInTheDocument()
    expect(screen.getByText('Tidak ada tugas terlambat')).toBeInTheDocument()
  })

  it('menampilkan error dan dapat memuat ulang', async () => {
    let calls = 0
    server.use(
      asUser(adminUser),
      http.get(`${API}/api/v1/dashboard`, () => {
        calls += 1
        if (calls === 1) return HttpResponse.json({ message: 'Server sedang sibuk.', code: 'http_error' }, { status: 503 })
        return HttpResponse.json({ data: dashboard })
      }),
    )
    renderApp('/dashboard')
    const user = userEvent.setup()

    expect(await screen.findByText('Dashboard gagal dimuat')).toBeInTheDocument()
    expect(screen.getByText('Server sedang sibuk.')).toBeInTheDocument()

    await user.click(screen.getAllByRole('button', { name: /Muat ulang/ }).at(-1))
    expect(await screen.findByRole('region', { name: 'Rapat' })).toBeInTheDocument()
  })

  it('menampilkan empty state saat belum ada data', async () => {
    const empty = {
      ...dashboard,
      stats: Object.fromEntries(Object.keys(dashboard.stats).map((k) => [k, 0])),
      upcoming: [],
      meeting_trend: dashboard.meeting_trend.map((m) => ({ ...m, total: 0, completed: 0, cancelled: 0 })),
      invitation_status: {},
      attendance_last_30_days: {},
      pending_minutes: [],
    }
    server.use(asUser(adminUser), http.get(`${API}/api/v1/dashboard`, () => HttpResponse.json({ data: empty })))
    renderApp('/dashboard')

    expect(await screen.findByText('Belum ada rapat terjadwal')).toBeInTheDocument()
    expect(screen.getByText('Belum ada data rapat')).toBeInTheDocument()
    expect(screen.getByText('Belum ada data absensi')).toBeInTheDocument()
  })
})
