import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { references } from './fixtures'

export const API = 'http://localhost:8000'

/** Handler default: belum login. Test menimpa sesuai skenario dengan server.use(...). */
export const handlers = [
  http.get(`${API}/sanctum/csrf-cookie`, () => new HttpResponse(null, { status: 204 })),
  http.get(`${API}/api/v1/auth/me`, () =>
    HttpResponse.json({ message: 'Sesi Anda telah berakhir.', code: 'unauthenticated' }, { status: 401 }),
  ),
  http.get(`${API}/api/v1/app-info`, () =>
    HttpResponse.json({ data: { app_name: 'RapatKu', institution_name: 'SMA Negeri Contoh' } }),
  ),
  http.get(`${API}/api/v1/references`, () => HttpResponse.json({ data: references })),
  http.get(`${API}/api/v1/notifications`, () => HttpResponse.json({ data: [], meta: { unread_count: 0 } })),
]

export const server = setupServer(...handlers)

export const asUser = (user) =>
  http.get(`${API}/api/v1/auth/me`, () => HttpResponse.json({ data: user }))
