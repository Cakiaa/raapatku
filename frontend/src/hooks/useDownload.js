import { useState } from 'react'
import { toast } from 'sonner'
import { blobErrorMessage, downloadFile } from '@/api/download'

/** Unduh berkas dengan status loading per tombol dan pesan error yang terbaca. */
export function useDownload() {
  const [busy, setBusy] = useState(null)
  const download = async (key, url, params, fallback) => {
    setBusy(key)
    try {
      await downloadFile(url, params, fallback)
    } catch (e) {
      toast.error(await blobErrorMessage(e))
    } finally {
      setBusy(null)
    }
  }
  return { busy, download }
}
