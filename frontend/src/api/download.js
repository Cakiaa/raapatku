import { http } from './axios'

/** Unduh berkas (PDF/Excel/DOCX) dari endpoint terautentikasi lalu simpan di perangkat. */
export async function downloadFile(url, params, fallbackName = 'unduhan') {
  const response = await http.get(url, { params, responseType: 'blob' })
  const disposition = response.headers['content-disposition'] ?? ''
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition)
  const filename = match ? decodeURIComponent(match[1]) : fallbackName
  const href = URL.createObjectURL(response.data)
  const a = document.createElement('a')
  a.href = href
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(href), 1000)
}

/** Error dari respons blob perlu dibaca ulang sebagai JSON agar pesannya tampil. */
export async function blobErrorMessage(error, fallback = 'Berkas gagal diunduh.') {
  try {
    const text = await error?.response?.data?.text?.()
    return JSON.parse(text).message ?? fallback
  } catch {
    return fallback
  }
}
