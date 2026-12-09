import { describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { renderApp } from '@/test/renderApp'
import { API, asUser, server } from '@/test/server'
import { adminUser, dashboard, pesertaUser } from '@/test/fixtures'

describe('Autentikasi', () => {
  it('mengarahkan pengguna tamu ke login dan menyimpan tujuan', async () => {
    const { router } = renderApp('/dashboard')

    expect(await screen.findByRole('heading', { name: 'Formulir Masuk Admin' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')
    expect(router.state.location.search).toBe('?redirect=%2Fdashboard')
    expect(await screen.findByAltText('SMA Negeri Contoh')).toBeInTheDocument()
  })

  it('memvalidasi formulir sebelum mengirim', async () => {
    renderApp('/login')
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Masuk' }))

    expect(await screen.findByText('Email wajib diisi.')).toBeInTheDocument()
    expect(screen.getByText('Kata sandi wajib diisi.')).toBeInTheDocument()
  })

  it('menampilkan error validasi dari server pada field', async () => {
    server.use(
      http.post(`${API}/api/v1/auth/login`, () =>
        HttpResponse.json(
          { message: 'Data yang dikirim tidak valid.', code: 'validation_error', errors: { email: ['Email atau kata sandi tidak sesuai.'] } },
          { status: 422 },
        ),
      ),
    )
    renderApp('/login')
    const user = userEvent.setup()

    await user.type(await screen.findByLabelText('Email'), 'admin@rapatku.test')
    await user.type(screen.getByLabelText('Kata sandi'), 'salah')
    await user.click(screen.getByRole('button', { name: 'Masuk' }))

    expect(await screen.findByText('Email atau kata sandi tidak sesuai.')).toBeInTheDocument()
  })

  it('menampilkan pesan bila server tidak dapat dihubungi', async () => {
    server.use(http.post(`${API}/api/v1/auth/login`, () => HttpResponse.error()))
    renderApp('/login')
    const user = userEvent.setup()

    await user.type(await screen.findByLabelText('Email'), 'admin@rapatku.test')
    await user.type(screen.getByLabelText('Kata sandi'), 'password')
    await user.click(screen.getByRole('button', { name: 'Masuk' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Tidak dapat terhubung ke server')
  })

  it('setelah login berhasil kembali ke halaman tujuan', async () => {
    let csrfRequested = false
    server.use(
      http.get(`${API}/sanctum/csrf-cookie`, () => {
        csrfRequested = true
        return new HttpResponse(null, { status: 204 })
      }),
      http.post(`${API}/api/v1/auth/login`, () => HttpResponse.json({ message: 'Login berhasil.', data: adminUser })),
      http.get(`${API}/api/v1/dashboard`, () => HttpResponse.json({ data: dashboard })),
    )
    const { router } = renderApp('/login?redirect=%2Fprofil')
    const user = userEvent.setup()

    await user.type(await screen.findByLabelText('Email'), 'admin@rapatku.test')
    await user.type(screen.getByLabelText('Kata sandi'), 'password')
    await user.click(screen.getByRole('button', { name: 'Masuk' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/profil'))
    expect(csrfRequested).toBe(true)
  })

  it('mengabaikan redirect ke situs lain (open redirect)', async () => {
    server.use(http.post(`${API}/api/v1/auth/login`, () => HttpResponse.json({ data: pesertaUser })))
    const { router } = renderApp('/login?redirect=%2F%2Fevil.example')
    const user = userEvent.setup()

    await user.type(await screen.findByLabelText('Email'), 'guru1@rapatku.test')
    await user.type(screen.getByLabelText('Kata sandi'), 'password')
    await user.click(screen.getByRole('button', { name: 'Masuk' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/beranda'))
  })

  it('pengguna yang sudah login tidak melihat halaman login', async () => {
    server.use(asUser(pesertaUser))
    const { router } = renderApp('/login')

    await waitFor(() => expect(router.state.location.pathname).toBe('/beranda'))
  })

  it('logout membersihkan sesi dan kembali ke login', async () => {
    let loggedOut = false
    server.use(
      asUser(pesertaUser),
      http.post(`${API}/api/v1/auth/logout`, () => {
        loggedOut = true
        return HttpResponse.json({ message: 'Anda telah keluar.' })
      }),
    )
    const { router } = renderApp('/beranda')
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: /menu profil/i }))
    await user.click(await screen.findByRole('menuitem', { name: 'Keluar' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(loggedOut).toBe(true)
  })
})
