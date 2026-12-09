import { config } from '../config'

/**
 * Klien API aplikasi "Arsip Berkas" (ARCHIVE_API_TYPE=arsip-berkas).
 *
 * Arsip Berkas tidak punya token tetap: login dengan akun (POST /auth/login → accessToken berumur pendek), lalu
 * berkas diunggah ke satu sub komponen: POST /sub-components/{id}/documents (multipart, field `files` + `description`).
 * Komponen & sub komponen tujuan dicari menurut nama dan dibuat bila belum ada.
 * Arsip Berkas tidak mengenal Idempotency-Key, jadi sebelum mengunggah dicek dulu apakah nama berkas yang sama
 * (berisi kode rapat & versi) sudah ada — pengiriman ulang tidak membuat duplikat.
 */
export class ArsipBerkasClient {
  constructor() {
    this.token = null
    this.subComponentId = null
  }

  get base() {
    return String(config.archiveApi.url).replace(/\/+$/, '')
  }

  async login() {
    const { username, password } = config.archiveApi
    if (!username || !password) throw new Error('ARCHIVE_API_USERNAME / ARCHIVE_API_PASSWORD belum diisi')
    const data = await this.call('POST', '/auth/login', { json: { username, password }, auth: false })
    if (!data?.accessToken) throw new Error('Login Arsip Berkas tidak mengembalikan accessToken')
    this.token = data.accessToken
  }

  /** Permintaan JSON/multipart; login otomatis, dan login ulang sekali bila token kedaluwarsa (401). */
  async call(method, path, { json, form, query, auth = true } = {}, retried = false) {
    if (auth && !this.token) await this.login()
    const url = new URL(this.base + path)
    for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined) url.searchParams.set(k, v)
    const headers = { Accept: 'application/json' }
    if (auth) headers.Authorization = `Bearer ${this.token}`
    let body
    if (json) {
      headers['Content-Type'] = 'application/json'
      body = JSON.stringify(json)
    } else if (form) body = form

    const res = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(config.archiveApi.timeoutMs) })
    if (res.status === 401 && auth && !retried) {
      this.token = null
      return this.call(method, path, { json, form, query, auth }, true)
    }
    const text = await res.text().catch(() => '')
    if (!res.ok) {
      const msg = text.replace(/\s+/g, ' ').trim()
      throw new Error(`Arsip Berkas ${method} ${path} → HTTP ${res.status}${msg ? `: ${[...msg].slice(0, 200).join('')}` : ''}`)
    }
    try {
      return text ? JSON.parse(text) : null
    } catch {
      return null
    }
  }

  /** id sub komponen tujuan (komponen ARCHIVE_API_COMPONENT › sub komponen ARCHIVE_API_SUB_COMPONENT). */
  async folder() {
    if (this.subComponentId) return this.subComponentId
    const { component, subComponent } = config.archiveApi
    const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b).trim().toLowerCase()

    const components = rows(await this.call('GET', '/components'))
    let comp = components.find((c) => same(c.name, component))
    if (!comp) comp = await this.call('POST', '/components', { json: { name: component, description: 'Dikirim otomatis oleh RapatKu' } })

    const detail = await this.call('GET', `/components/${comp.id}`)
    const subs = rows(detail?.subComponents ?? detail?.sub_components ?? detail?.children)
    let sub = subs.find((s) => same(s.name, subComponent))
    if (!sub) {
      sub = await this.call('POST', '/sub-components', {
        json: { name: subComponent, description: 'Notulensi rapat yang diterbitkan di RapatKu', componentId: comp.id },
      })
    }
    if (!sub?.id) throw new Error('Sub komponen Arsip Berkas tidak ditemukan / gagal dibuat')
    this.subComponentId = sub.id
    return sub.id
  }

  async exists(subId, filename) {
    const list = rows(await this.call('GET', `/sub-components/${subId}/documents`, { query: { search: filename, limit: 50, page: 1 } }))
    return list.some((d) => (d.originalName ?? d.original_name ?? d.name) === filename)
  }

  /** false = berkas dengan nama sama sudah ada (tidak diunggah ulang). */
  async upload({ filename, buffer, mime, description }) {
    let subId = await this.folder()
    try {
      if (await this.exists(subId, filename)) return false
    } catch (e) {
      if (!/HTTP 404/.test(e.message)) throw e
      this.subComponentId = null // sub komponen dihapus di Arsip Berkas: cari / buat lagi
      subId = await this.folder()
    }
    const form = new FormData()
    form.append('files', new Blob([buffer], { type: mime }), filename)
    if (description) form.append('description', description)
    await this.call('POST', `/sub-components/${subId}/documents`, { form })
    return true
  }
}

/** Respons daftar bisa berupa array atau objek berhalaman ({ data | items | rows: [...] }). */
function rows(v) {
  if (Array.isArray(v)) return v
  for (const k of ['data', 'items', 'rows', 'documents', 'results']) if (Array.isArray(v?.[k])) return v[k]
  return []
}

/** Keterangan singkat berkas di Arsip Berkas, dari metadata notulensi. */
export function describe(meta) {
  const parts = [
    `Notulensi ${meta.judul_rapat} (${meta.kode_rapat})`,
    meta.waktu_mulai && `Waktu: ${meta.waktu_mulai}`,
    meta.tempat && `Tempat: ${meta.tempat}`,
    meta.pimpinan_rapat && `Pimpinan: ${meta.pimpinan_rapat}`,
    meta.notulis && `Notulis: ${meta.notulis}`,
    `Versi ${meta.versi}`,
    meta.diterbitkan_pada && `Diterbitkan ${meta.diterbitkan_pada}${meta.diterbitkan_oleh ? ` oleh ${meta.diterbitkan_oleh}` : ''}`,
    'Sumber: RapatKu',
  ]
  // Arsip Berkas menolak keterangan > 255 karakter (HTTP 400).
  return [...parts.filter(Boolean).join(' · ')].slice(0, 255).join('')
}
