import { Catch, HttpException, Injectable } from '@nestjs/common'
import { from, mergeMap } from 'rxjs'
import { ApiError, ValidationError } from './http-errors'

/**
 * Format error API yang konsisten: { message, code, errors? } — padanan withExceptions() di
 * bootstrap/app.php Laravel.
 */
@Catch()
export class ApiExceptionFilter {
  catch(exception, host) {
    const ctx = host.switchToHttp()
    const req = ctx.getRequest()
    const res = ctx.getResponse()
    const { status, body, headers } = render(exception, req)
    const send = () => {
      if (res.headersSent) return
      for (const [k, v] of Object.entries(headers ?? {})) res.setHeader(k, v)
      res.status(status).json(body)
    }
    // Sesi (mis. token CSRF baru) tetap disimpan sebelum respons error dikirim.
    Promise.resolve(req.persistSession?.()).catch(() => {}).finally(send)
  }
}

const statusCode = (status) => ({ 403: 'forbidden', 409: 'conflict', 422: 'unprocessable' })[status] ?? 'http_error'

export function render(e, req) {
  const json = (status, message, code, extra = {}) => ({ status, body: { message, code, ...extra } })

  if (e instanceof ValidationError) {
    if (e.status === 429) {
      const first = Object.values(e.errors).flat()[0]
      return json(429, first, 'too_many_attempts', { errors: e.errors })
    }
    return json(e.status, 'Data yang dikirim tidak valid.', 'validation_error', { errors: e.errors })
  }

  if (e instanceof ApiError) {
    if (e.body) return { status: e.status, body: e.body }
    if (e.plain && e.status !== 401 && e.status !== 429) {
      return json(e.status, e.message || 'Terjadi kesalahan.', statusCode(e.status))
    }
    const headers = e.retryAfter !== undefined ? { 'Retry-After': String(e.retryAfter) } : undefined
    switch (e.status) {
      case 401:
        return json(401, e.message || 'Sesi Anda telah berakhir. Silakan masuk kembali.', e.code ?? 'unauthenticated')
      case 403:
        return json(403, e.message || 'Anda tidak memiliki akses untuk tindakan ini.', e.code ?? 'forbidden')
      case 404:
        return json(404, 'Data tidak ditemukan.', 'not_found')
      case 419:
        return json(419, 'Token keamanan kedaluwarsa. Muat ulang halaman.', 'csrf_mismatch')
      case 429:
        return { ...json(429, 'Terlalu banyak permintaan. Coba lagi sebentar lagi.', 'too_many_requests'), headers }
      default:
        return json(e.status, e.message || 'Terjadi kesalahan.', e.code ?? statusCode(e.status))
    }
  }

  // Error bawaan Nest/Express (rute tidak ada, JSON rusak, berkas terlalu besar).
  if (e instanceof HttpException) {
    const status = e.getStatus()
    if (status === 404) return json(404, 'Data tidak ditemukan.', 'not_found')
    if (status === 413) return json(422, 'Data yang dikirim tidak valid.', 'validation_error', { errors: { file: ['Berkas terlalu besar.'] } })
    if (status === 400) return json(400, 'Format permintaan tidak valid.', 'http_error')
    return json(status, e.message || 'Terjadi kesalahan.', statusCode(status))
  }
  if (e?.type === 'entity.parse.failed' || e?.status === 400) return json(400, 'Format permintaan tidak valid.', 'http_error')

  // Error tak terduga: jangan bocorkan detail ke klien.
  console.error(`[${new Date().toISOString()}] ${req?.method} ${req?.originalUrl}`, e)
  return json(500, 'Terjadi kesalahan pada server.', 'server_error')
}

/** Simpan sesi ke database sebelum respons sukses dikirim (hindari balapan login → request berikutnya). */
@Injectable()
export class SessionPersistInterceptor {
  intercept(context, next) {
    const req = context.switchToHttp().getRequest()
    return next.handle().pipe(
      mergeMap((data) =>
        from(
          (async () => {
            await req.persistSession?.()
            return data
          })(),
        ),
      ),
    )
  }
}

/** Header keamanan dasar untuk semua respons backend (SecurityHeaders middleware). */
export function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
  // Respons API berisi data pribadi: jangan disimpan cache bersama/proxy.
  if (req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store, private')
  if (req.secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
  next()
}
