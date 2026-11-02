import { describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { renderApp } from '@/test/renderApp'
import { API, asUser, server } from '@/test/server'
import { adminUser } from '@/test/fixtures'

const page = [
  asUser(adminUser),
  http.get(`${API}/api/v1/users`, () => HttpResponse.json({ data: [], meta: { current_page: 1, last_page: 1, total: 0, from: null, to: null }, links: {} })),
  http.get(`${API}/api/v1/departments`, () => HttpResponse.json({ data: [] })),
  http.get(`${API}/api/v1/positions`, () => HttpResponse.json({ data: [{ id: 4, code: 'GURU', name: 'Guru', level: 10, is_active: true }] })),
]

async function openDialog() {
  renderApp('/participants')
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: /Impor peserta/ }))
  const file = new File(['Nama,Email,Kategori\nA,a@x.id,Guru'], 'peserta.csv', { type: 'text/csv' })
  await user.upload(screen.getByLabelText(/Berkas Excel/), file)
  await user.type(screen.getByLabelText(/Kata sandi awal/), 'Smam1ta2026')
  return user
}

describe('Impor peserta', () => {
  it('menampilkan baris yang perlu diperbaiki', async () => {
    server.use(
      ...page,
      http.post(`${API}/api/v1/users/import`, () => HttpResponse.json({
        message: '1 baris perlu diperbaiki. Belum ada peserta yang diimpor.', code: 'import_invalid',
        rows: [{ row: 3, name: 'Ganda', errors: ['Email ada@x.id sudah terdaftar.'] }],
      }, { status: 422 })),
    )
    const user = await openDialog()
    await user.click(screen.getByRole('button', { name: 'Impor' }))
    expect(await screen.findByText('1 baris perlu diperbaiki. Belum ada peserta yang diimpor.')).toBeInTheDocument()
    expect(screen.getByText(/Baris 3 \(Ganda\):/)).toBeInTheDocument()
    expect(screen.getByText(/Email ada@x.id sudah terdaftar\./)).toBeInTheDocument()
  })

  it('mengirim berkas sebagai multipart lalu menutup dialog', async () => {
    let sent
    server.use(
      ...page,
      http.post(`${API}/api/v1/users/import`, async ({ request }) => {
        // Isi multipart tidak dibaca di sini (stream FormData jsdom tidak dapat dibaca MSW);
        // isi berkas & kata sandi diuji menyeluruh di test backend (backend-js/test/import.test.js).
        sent = { multipart: /multipart\/form-data/.test(request.headers.get('content-type') ?? '') }
        return HttpResponse.json({ message: '1 peserta berhasil diimpor.', data: { created: 1 } }, { status: 201 })
      }),
    )
    const user = await openDialog()
    await user.click(screen.getByRole('button', { name: 'Impor' }))
    // renderApp tidak memasang <Toaster>, jadi yang diperiksa: request terkirim & dialog tertutup.
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(sent).toEqual({ multipart: true })
  })
})
