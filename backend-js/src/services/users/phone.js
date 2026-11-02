/** Nomor WhatsApp dalam format yang diterima Cloud API (digit saja, kode negara 62). */
export function whatsappNumber(phone) {
  if (!phone) return null
  let digits = String(phone).replace(/\D+/g, '')
  if (digits.startsWith('0')) digits = `62${digits.slice(1)}`
  return digits || null
}
