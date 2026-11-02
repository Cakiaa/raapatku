/**
 * Error HTTP aplikasi. Exception filter mengubahnya ke format API yang konsisten:
 * { message, code, errors? } — sama dengan bootstrap/app.php di backend Laravel.
 */
export class ApiError extends Error {
  constructor(status, message = '', { code, body, retryAfter, plain = false } = {}) {
    super(message)
    this.status = status
    this.code = code
    /** Body JSON utuh (mis. abort(response()->json(...)) di Laravel). */
    this.body = body
    this.retryAfter = retryAfter
    /** true = `throw new HttpException(...)`: pesan selalu dipertahankan (termasuk 404). */
    this.plain = plain
  }
}

/** Padanan `throw new HttpException(status, message)` di service Laravel. */
export const httpException = (status, message) => new ApiError(status, message, { plain: true })

export class ValidationError extends Error {
  constructor(errors, status = 422) {
    super('Data yang dikirim tidak valid.')
    this.errors = errors
    this.status = status
  }

  static withMessages(messages, status = 422) {
    const errors = {}
    for (const [field, value] of Object.entries(messages)) errors[field] = Array.isArray(value) ? value : [value]
    return new ValidationError(errors, status)
  }
}

/**
 * abort(status, message) Laravel: 404 → NotFoundHttpException ("Data tidak ditemukan."),
 * status lain → HttpException biasa (pesan apa adanya; kosong → "Terjadi kesalahan.").
 * Penolakan otorisasi (authorize()/can:) memakai forbidden().
 */
export function abort(status, message = '', options) {
  throw new ApiError(status, message, { plain: status !== 404, ...options })
}

export function abortIf(condition, status, message = '', options) {
  if (condition) abort(status, message, options)
}

export function abortUnless(condition, status, message = '', options) {
  if (!condition) abort(status, message, options)
}

export const notFound = () => abort(404, 'Data tidak ditemukan.')
export const forbidden = (message) => abort(403, message || 'Anda tidak memiliki akses untuk tindakan ini.')
