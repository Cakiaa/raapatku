import { toast } from 'sonner'

export async function copyText(text, success = 'Disalin.') {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(success)
    return true
  } catch {
    toast.error('Tidak dapat menyalin otomatis. Salin secara manual.')
    return false
  }
}
