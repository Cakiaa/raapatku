import { describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { renderApp } from '@/test/renderApp'
import { API, asUser, server } from '@/test/server'
import { adminUser, pesertaUser } from '@/test/fixtures'

const common = [
  asUser(adminUser),
  http.get(`${API}/api/v1/meetings/conflicts`, () => HttpResponse.json({ data: [] })),
  http.get(`${API}/api/v1/positions`, () => HttpResponse.json({ data: [
    { id: 2, code: 'WAKA', name: 'Wakil Kepala Sekolah', level: 2, is_active: true },
    { id: 4, code: 'GURU', name: 'Guru', level: 10, is_active: true },
  ] })),
  http.get(`${API}/api/v1/users/options`, ({ request }) => {
    const all = [
      { id: 2, name: 'Dra. Siti Rahmawati', position: 'Kepala Sekolah', department: null },
      { id: 5, name: 'Ahmad Fauzi', position: 'Guru', department: null },
      { id: 6, name: 'Dewi Lestari', position: 'Guru', department: null },
    ]
    const positionId = new URL(request.url).searchParams.get('position_id')
    return HttpResponse.json({ data: positionId === '4' ? all.filter((u) => u.position === 'Guru') : all })
  }),
]

describe('Formulir rapat', () => {
  it('validasi Zod: judul, agenda, waktu selesai, link online, pimpinan', async () => {
    server.use(...common)
    renderApp('/meetings/new')
    const user = userEvent.setup()

    await screen.findByRole('heading', { name: 'Rapat baru' })
    await screen.findByRole('option', { name: 'Online' })
    await user.selectOptions(screen.getByLabelText(/Jenis rapat/), 'online')
    await user.clear(screen.getByLabelText(/Jam rapat selesai/))
    await user.type(screen.getByLabelText(/Jam rapat selesai/), '08:00')
    await user.click(screen.getByRole('button', { name: 'Simpan & jadwalkan' }))

    expect(await screen.findByText('Judul wajib diisi.')).toBeInTheDocument()
    expect(screen.getByText('Agenda wajib diisi.')).toBeInTheDocument()
    expect(screen.getByText('Jam selesai harus setelah jam mulai.')).toBeInTheDocument()
    expect(screen.getByText('Link rapat wajib untuk rapat online/hybrid.')).toBeInTheDocument()
    expect(screen.getByText('Pilih pimpinan rapat.')).toBeInTheDocument()
    expect(screen.queryByLabelText(/Absensi dibuka/)).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/^Lokasi/)).not.toBeInTheDocument()
  })

  it('menyimpan rapat dengan peserta lalu membuka detail', async () => {
    let payload
    server.use(
      ...common,
      http.post(`${API}/api/v1/meetings`, async ({ request }) => {
        payload = await request.json()
        return HttpResponse.json({ message: 'Rapat dijadwalkan.', data: { id: 77 } }, { status: 201 })
      }),
      http.get(`${API}/api/v1/meetings/77`, () => HttpResponse.json({ message: 'stop' }, { status: 404 })),
    )
    const { router } = renderApp('/meetings/new')
    const user = userEvent.setup()

    await screen.findByRole('option', { name: 'Rapat Dewan Guru' })
    await user.type(await screen.findByLabelText(/Judul/), 'Rapat Dewan Guru')
    await user.selectOptions(screen.getByLabelText(/Kategori/), 'rapat_guru')
    await user.type(screen.getByLabelText(/^Agenda/), 'Evaluasi')
    await user.type(screen.getByLabelText(/^Ruangan/), 'Ruang Rapat 1')
    await user.click(screen.getByLabelText(/Pimpinan rapat/))
    await user.click(await screen.findByRole('button', { name: /Dra. Siti Rahmawati/ }))
    const ahmadRow = (await screen.findByText('Ahmad Fauzi')).closest('li')
    await user.click(await screen.findByRole('button', { name: 'Pilih semua sebagai wajib' }))
    await user.click(screen.getByRole('button', { name: 'Simpan & jadwalkan' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/meetings/77'))
    expect(payload).toMatchObject({ title: 'Rapat Dewan Guru', leader_id: 2, required_participant_ids: [5, 6], publish: true, type: 'offline', room: 'Ruang Rapat 1', location: null })
    // Batas konfirmasi, jendela absensi & toleransi tidak lagi dikirim: backend memakai nilai otomatis.
    for (const key of ['confirmation_deadline', 'attendance_open_at', 'attendance_close_at', 'late_tolerance_minutes']) expect(payload).not.toHaveProperty(key)
  })

  it('memilih semua peserta dalam satu kategori (mis. semua Guru) sebagai opsional', async () => {
    server.use(...common)
    renderApp('/meetings/new')
    const user = userEvent.setup()
    await screen.findByRole('option', { name: 'Guru' })
    await user.selectOptions(screen.getByLabelText('Filter kategori peserta'), '4')
    await user.click(await screen.findByRole('button', { name: 'Pilih semua Guru sebagai opsional' }))
    expect(await screen.findByText('0 wajib, 2 opsional')).toBeInTheDocument()
  })

  it('peserta tidak dapat membuka formulir rapat baru', async () => {
    server.use(asUser(pesertaUser))
    renderApp('/meetings/new')
    expect(await screen.findByRole('heading', { name: /bukan untuk peran Anda/ })).toBeInTheDocument()
  })

  it('error validasi server dipasang ke field', async () => {
    server.use(
      ...common,
      http.post(`${API}/api/v1/meetings`, () => HttpResponse.json({
        message: 'Data yang dikirim tidak valid.', code: 'validation_error',
        errors: { date: ['Tanggal dan waktu mulai tidak boleh di masa lalu.'] },
      }, { status: 422 })),
    )
    renderApp('/meetings/new')
    const user = userEvent.setup()
    await screen.findByRole('option', { name: 'Rapat Dewan Guru' })
    await user.type(await screen.findByLabelText(/Judul/), 'X')
    await user.selectOptions(screen.getByLabelText(/Kategori/), 'rapat_guru')
    await user.type(screen.getByLabelText(/^Agenda/), 'Y')
    await user.type(screen.getByLabelText(/^Ruangan/), 'Z')
    await user.click(screen.getByLabelText(/Pimpinan rapat/))
    await user.click(await screen.findByRole('button', { name: /Dra. Siti Rahmawati/ }))
    await user.click(screen.getByRole('button', { name: 'Simpan & jadwalkan' }))

    expect(await screen.findByText('Tanggal dan waktu mulai tidak boleh di masa lalu.')).toBeInTheDocument()
  })
})
