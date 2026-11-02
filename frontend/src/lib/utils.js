import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs) {
  return twMerge(clsx(inputs))
}

/** Penyimpanan preferensi UI ringan. Boleh gagal (mode privat, storage diblokir). */
export const prefs = {
  get(key, fallback) {
    try {
      const raw = window.localStorage.getItem(`rapatku:${key}`)
      return raw === null ? fallback : JSON.parse(raw)
    } catch {
      return fallback
    }
  },
  set(key, value) {
    try {
      window.localStorage.setItem(`rapatku:${key}`, JSON.stringify(value))
    } catch {
      /* abaikan */
    }
  },
}

/** Peserta hasil impor tanpa email memakai alamat pengganti @tanpa-email.invalid (tidak dipakai untuk login). */
export const isPlaceholderEmail = (email) => String(email ?? '').toLowerCase().endsWith('@tanpa-email.invalid')
