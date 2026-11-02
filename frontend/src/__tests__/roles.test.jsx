import { describe, expect, it } from 'vitest'
import { screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { renderApp } from '@/test/renderApp'
import { API, asUser, server } from '@/test/server'
import { adminUser, dashboard, pesertaUser } from '@/test/fixtures'

describe('Tampilan berdasarkan role', () => {
  it('Admin melihat menu Dashboard dan administrasi', async () => {
    server.use(asUser(adminUser), http.get(`${API}/api/v1/dashboard`, () => HttpResponse.json({ data: dashboard })))
    renderApp('/')

    const nav = await screen.findByRole('navigation')
    expect(within(nav).getByRole('link', { name: 'Dashboard' })).toBeInTheDocument()
    expect(within(nav).getByText('Pengguna')).toBeInTheDocument()
    expect(within(nav).queryByRole('link', { name: 'Beranda' })).not.toBeInTheDocument()
  })

  it('Peserta diarahkan ke beranda dan tidak melihat menu admin', async () => {
    // Beranda memuat rapat & tugas; tanpa mock, request bocor ke backend sungguhan bila sedang berjalan.
    const empty = () => HttpResponse.json({ data: [], meta: { current_page: 1, last_page: 1, total: 0 } })
    server.use(asUser(pesertaUser), http.get(`${API}/api/v1/meetings`, empty), http.get(`${API}/api/v1/follow-ups`, empty))
    const { router } = renderApp('/')

    expect(await screen.findByRole('heading', { name: /Halo, Ahmad Fauzi/ })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/beranda')
    // Tunggu data beranda selesai agar tidak ada request yang tertinggal ke test berikutnya.
    expect(await screen.findByText('Tidak ada rapat terjadwal')).toBeInTheDocument()
    expect(await screen.findByText('Tidak ada tugas terbuka')).toBeInTheDocument()

    const nav = screen.getByRole('navigation')
    expect(within(nav).queryByText('Dashboard')).not.toBeInTheDocument()
    expect(within(nav).queryByText('Pengguna')).not.toBeInTheDocument()
    expect(within(nav).queryByText('Undangan WhatsApp')).not.toBeInTheDocument()
    expect(within(nav).getByText('Rapat')).toBeInTheDocument()
  })

  it('Peserta yang membuka /dashboard langsung melihat halaman akses ditolak', async () => {
    server.use(asUser(pesertaUser))
    renderApp('/dashboard')

    expect(await screen.findByRole('heading', { name: /bukan untuk peran Anda/ })).toBeInTheDocument()
  })

  it('Admin melihat semua modul sebagai tautan aktif', async () => {
    server.use(asUser(adminUser), http.get(`${API}/api/v1/dashboard`, () => HttpResponse.json({ data: dashboard })))
    renderApp('/dashboard')

    const nav = await screen.findByRole('navigation')
    for (const label of ['Rapat', 'Kalender', 'Notulensi', 'Tindak lanjut', 'Laporan', 'Pengguna', 'Pengaturan']) {
      expect(within(nav).getByRole('link', { name: label })).toBeInTheDocument()
    }
    // Undangan WhatsApp dinonaktifkan; undangan dibagikan lewat tautan rapat.
    expect(within(nav).queryByText('Undangan WhatsApp')).not.toBeInTheDocument()
  })
})
