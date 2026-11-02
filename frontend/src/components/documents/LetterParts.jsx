import { useState } from 'react'
import { BrandMark } from '@/components/layout/BrandMark'
import { formatDate } from '@/lib/format'

/** Kop surat sekolah: logo, induk organisasi, nama sekolah, alamat & kontak (baris kosong dilewati), garis ganda. */
export function Letterhead({ letter, title }) {
  const contact = [letter.phone && `Telp. ${letter.phone}`, letter.email, letter.website].filter(Boolean).join(' · ')
  return (
    <header>
      <div className="flex items-center gap-4">
        <BrandMark className="size-16 shrink-0 print:size-20" />
        <div className="min-w-0 flex-1 text-center sm:text-left print:text-center">
          {title && <p className="text-[11px] font-semibold tracking-[0.14em] text-muted uppercase print:hidden">{title}</p>}
          {letter.parent && <p className="text-[12px] leading-tight font-semibold text-ink-900 uppercase">{letter.parent}</p>}
          <p className="text-[17px] leading-tight font-extrabold tracking-tight text-ink-900 uppercase print:text-xl">{letter.institution_name}</p>
          {letter.address && <p className="mt-0.5 text-[12px] leading-snug text-muted print:text-black">{letter.address}</p>}
          {contact && <p className="text-[12px] leading-snug text-muted print:text-black">{contact}</p>}
        </div>
      </div>
      <div className="mt-3 space-y-[3px]" aria-hidden>
        <div className="h-[3px] bg-ink-900 print:bg-black" />
        <div className="h-px bg-ink-900 print:bg-black" />
      </div>
    </header>
  )
}

/** "Kota, tanggal" di atas tanda tangan atau di kanan nomor surat. */
export function placeDate(letter, date, timeZone) {
  const d = formatDate(date, { timeZone, weekday: false })
  return letter.city ? `${letter.city}, ${d}` : d
}

/**
 * Blok tanda tangan. Gambar tanda tangan/stempel opsional: letakkan di frontend/public/brand/ttd.png
 * dan stempel.png (PNG transparan); bila tidak ada, ruang kosong untuk tanda tangan basah.
 */
export function SignatureBlock({ letter, date, timeZone, greeting = 'Hormat kami,' }) {
  const [hasSignature, setHasSignature] = useState(true)
  const [hasStamp, setHasStamp] = useState(true)
  const signer = letter.signer ?? {}
  return (
    <div className="flex justify-end">
      <div className="min-w-[14rem] text-center text-sm leading-6">
        {date && <p>{placeDate(letter, date, timeZone)}</p>}
        <p>{greeting}</p>
        <p>{signer.title}</p>
        <div className="relative mx-auto h-20 w-48">
          {hasStamp && (
            <img src="/brand/stempel.png" alt="" aria-hidden onError={() => setHasStamp(false)} className="absolute top-0 left-0 h-20 w-20 object-contain opacity-80" />
          )}
          {hasSignature && (
            <img src="/brand/ttd.png" alt="" aria-hidden onError={() => setHasSignature(false)} className="absolute inset-0 m-auto h-20 w-auto object-contain" />
          )}
        </div>
        <p className="font-bold underline underline-offset-4">{signer.name}</p>
        {signer.nip && /\d{5,}/.test(signer.nip) && <p className="text-[13px]">NIP/NBM. {signer.nip}</p>}
      </div>
    </div>
  )
}
