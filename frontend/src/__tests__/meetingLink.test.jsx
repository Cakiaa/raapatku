import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { renderApp } from '@/test/renderApp'
import { API, asUser, server } from '@/test/server'
import { adminUser, attendanceSheetFixture, meetingLinkFixture, participantStatusFixture } from '@/test/fixtures'
import { ShareLinkCard } from '@/components/meetings/ShareLinkCard'

const TOKEN = '10-abc123'
const PUBLIC = `${API}/api/v1/public/meetings/${TOKEN}`

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})

describe('Tautan rapat (peserta tanpa login)', () => {
  it('menampilkan surat undangan resmi dan daftar nama peserta', async () => {
    server.use(http.get(PUBLIC, () => HttpResponse.json({ data: meetingLinkFixture() })))
    renderApp(`/rapat/${TOKEN}`)

    const letter = await screen.findByRole('article', { name: /Surat undangan/ })
    expect(within(letter).getByText('010/UND/X/2026')).toBeInTheDocument()
    expect(within(letter).getByText('Penting')).toBeInTheDocument()
    expect(within(letter).getByText('Kepala Sekolah SMA Negeri Contoh')).toBeInTheDocument()
    expect(within(letter).getByText('Bapak/Ibu Peserta Rapat')).toBeInTheDocument()
    // Acara bernomor dipecah menjadi daftar.
    expect(within(letter).getByText('Pembukaan')).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Ahmad Fauzi, S.Pd. — Guru' })).toBeInTheDocument()
  })

  it('absen mandiri wajib kode verifikasi lalu menampilkan status hadir', async () => {
    let sentCode = null
    server.use(
      http.get(PUBLIC, () => HttpResponse.json({ data: meetingLinkFixture() })),
      http.get(`${PUBLIC}/participants/21`, () => HttpResponse.json({ data: participantStatusFixture() })),
      http.post(`${PUBLIC}/participants/21/check-in`, async ({ request }) => {
        sentCode = (await request.json()).code
        return HttpResponse.json({
          message: 'Ahmad Fauzi, S.Pd. tercatat hadir pukul 12:40.',
          data: participantStatusFixture({ can_check_in: false, participant: { attendance_status: 'present', checked_in_at: '2026-10-23T05:40:00+00:00' } }),
        })
      }),
    )
    renderApp(`/rapat/${TOKEN}`)
    const user = userEvent.setup()

    await user.selectOptions(await screen.findByLabelText('Nama peserta'), '21')
    // Surat menjadi personal.
    expect(await screen.findByText('Bapak/Ibu Ahmad Fauzi, S.Pd.')).toBeInTheDocument()

    const button = await screen.findByRole('button', { name: /Absen sekarang/ })
    expect(button).toBeDisabled()
    await user.type(screen.getByLabelText(/Kode verifikasi/), '031')
    expect(button).toBeEnabled()
    await user.click(button)

    expect(await screen.findByText('Ahmad Fauzi, S.Pd. sudah tercatat hadir')).toBeInTheDocument()
    expect(sentCode).toBe('031')
  })

  it('peserta tanpa kode dapat mengonfirmasi rencana kehadiran', async () => {
    let body = null
    const dewi = { id: 22, name: 'Dewi Lestari', position: 'Guru' }
    server.use(
      http.get(PUBLIC, () => HttpResponse.json({ data: meetingLinkFixture() })),
      http.get(`${PUBLIC}/participants/22`, () => HttpResponse.json({ data: participantStatusFixture({ needs_code: false, participant: dewi }) })),
      http.post(`${PUBLIC}/participants/22/confirm`, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({
          message: 'Terima kasih, konfirmasi kehadiran tersimpan.',
          data: participantStatusFixture({ needs_code: false, participant: { ...dewi, confirmation_status: 'not_attending' } }),
        })
      }),
    )
    renderApp(`/rapat/${TOKEN}`)
    const user = userEvent.setup()

    await user.selectOptions(await screen.findByLabelText('Nama peserta'), '22')
    expect(screen.queryByLabelText(/Kode verifikasi/)).not.toBeInTheDocument()
    await user.type(await screen.findByLabelText('Catatan'), 'Dinas luar')
    await user.click(screen.getByRole('button', { name: 'Tidak dapat hadir' }))

    expect(await screen.findByRole('button', { name: /Tidak dapat hadir/, pressed: true })).toBeInTheDocument()
    expect(body).toEqual({ status: 'not_attending', note: 'Dinas luar', code: null })
  })

  it('rapat dibatalkan: cap DIBATALKAN tanpa formulir absen', async () => {
    server.use(http.get(PUBLIC, () => HttpResponse.json({ data: meetingLinkFixture({ meeting: { status: 'cancelled', cancel_reason: 'Bentrok' } }) })))
    renderApp(`/rapat/${TOKEN}`)

    expect(await screen.findByRole('alert')).toHaveTextContent('Rapat ini dibatalkan: Bentrok')
    expect(screen.queryByLabelText('Nama peserta')).not.toBeInTheDocument()
  })

  it('tautan tidak dikenal menampilkan pesan yang jelas', async () => {
    server.use(http.get(PUBLIC, () => HttpResponse.json({ message: 'Data tidak ditemukan.', code: 'not_found' }, { status: 404 })))
    renderApp(`/rapat/${TOKEN}`)
    expect(await screen.findByRole('heading', { name: 'Undangan tidak ditemukan' })).toBeInTheDocument()
  })
})

describe('Daftar hadir cetak', () => {
  it('menampilkan kop, peserta, jam hadir, dan mode formulir kosong', async () => {
    server.use(asUser(adminUser), http.get(`${API}/api/v1/meetings/10/attendance-sheet`, () => HttpResponse.json({ data: attendanceSheetFixture() })))
    renderApp('/meetings/10/daftar-hadir')
    const user = userEvent.setup()

    expect(await screen.findByRole('heading', { name: 'Daftar Hadir' })).toBeInTheDocument()
    expect(screen.getByText('Nomor: 010/UND/X/2026')).toBeInTheDocument()
    expect(screen.getByText('Jl. Pendidikan No. 1')).toBeInTheDocument()
    const rows = screen.getAllByRole('row')
    expect(within(rows.find((r) => r.textContent.includes('Dra. Siti Rahmawati'))).getByText('13:02')).toBeInTheDocument()
    // Baris rekap (label sama dengan status di tabel, mis. "Hadir"): ambil baris yang berisi jumlah orang.
    const recap = (label) => screen.getAllByText(label).map((el) => el.closest('tr').textContent).find((t) => t.includes('orang'))
    expect(recap('Jumlah undangan')).toContain('2 orang')
    expect(recap('Hadir')).toContain('1 orang')
    expect(recap('Tidak hadir / belum absen')).toContain('1 orang')
    expect(screen.getByRole('button', { name: /Cetak/ })).toBeInTheDocument()

    await user.click(screen.getByLabelText(/Formulir kosong/))
    expect(screen.queryByText('13:02')).not.toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Jam' })).not.toBeInTheDocument()
  })
})

describe('Kartu tautan undangan (Admin)', () => {
  const meeting = {
    id: 10, title: 'Rapat Evaluasi', status: 'scheduled', timezone: 'Asia/Jakarta', type: 'offline', room: 'Ruang 1', location: null,
    start_at: '2026-10-23T06:00:00+00:00', end_at: '2026-10-23T08:00:00+00:00', agenda: 'Evaluasi', leader: { name: 'Kepala' },
    share_url: 'http://example.test/rapat/10-abc', share_path: '/rapat/10-abc', can: { update: true },
  }
  const renderCard = (m) =>
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter><ShareLinkCard meeting={m} /></MemoryRouter>
      </QueryClientProvider>,
    )

  it('memakai alamat yang sedang dibuka dan menyediakan cetak undangan & daftar hadir', async () => {
    renderCard(meeting)
    const url = `${window.location.origin}/rapat/10-abc`
    expect(screen.getByText(url)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Cetak undangan/ })).toHaveAttribute('href', `${url}?cetak=1`)
    expect(screen.getByRole('link', { name: /Cetak daftar hadir/ })).toHaveAttribute('href', '/meetings/10/daftar-hadir')
    expect(screen.getByRole('button', { name: /Salin pengingat/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Bagikan ke WhatsApp/ }).getAttribute('href')).toContain(encodeURIComponent(url))
    // jsdom berjalan di localhost → peringatan agar Admin membuka lewat alamat jaringan.
    expect(screen.getByText(/tidak bisa dibuka dari HP peserta/)).toBeInTheDocument()
  })

  it('rapat draft belum punya tautan', () => {
    renderCard({ ...meeting, status: 'draft', share_url: null, share_path: null })
    expect(screen.getByText(/Jadwalkan rapat untuk mendapatkan tautan/)).toBeInTheDocument()
  })
})
