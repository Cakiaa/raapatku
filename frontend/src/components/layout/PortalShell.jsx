import { ChevronRight, Globe, MapPin, Phone } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Kerangka halaman publik bergaya portal kegiatan: latar biru, kartu kop (logo · identitas sekolah · nama sistem),
 * lalu konten. letter = data kop sekolah (institution_name, parent, address, website, phone); semuanya opsional.
 */
export function PortalShell({ letter, system = 'Sistem Rapat', children, className }) {
  const name = letter?.institution_name ?? 'SMA Muhammadiyah 1 Taman'
  return (
    <div className="min-h-dvh bg-linear-to-br from-portal-400 via-portal-500 to-portal-600 print:min-h-0 print:bg-white print:bg-none">
      <div className={cn('mx-auto max-w-6xl px-4 pt-5 pb-12 sm:px-6 sm:pt-6 print:max-w-none print:p-0', className)}>
        <header className="flex flex-col items-center gap-4 rounded-2xl bg-surface px-5 py-5 shadow-[0_10px_30px_-18px_rgb(10_40_80/0.5)] sm:px-8 md:flex-row md:gap-6 print:hidden">
          <img src="/brand/logo-horizontal.png" alt={name} className="h-auto w-56 shrink-0 sm:w-64" />
          <div className="hidden w-[3px] self-stretch rounded-full bg-portal-600 md:block" aria-hidden />
          <div className="min-w-0 text-center md:text-left">
            <p className="text-base leading-tight font-bold text-ink-900 sm:text-lg">{name}</p>
            {letter?.parent && <p className="mt-0.5 text-[13px] font-semibold text-text">{letter.parent}</p>}
            {letter?.address && <p className="mt-0.5 flex items-start justify-center gap-1 text-xs text-muted md:justify-start"><MapPin className="mt-px size-3.5 shrink-0" aria-hidden />{letter.address}</p>}
            {letter?.website && <p className="flex items-center justify-center gap-1 text-xs text-muted md:justify-start"><Globe className="size-3.5 shrink-0" aria-hidden />{letter.website}</p>}
            {letter?.phone && <p className="flex items-center justify-center gap-1 text-xs text-muted md:justify-start"><Phone className="size-3.5 shrink-0" aria-hidden />{letter.phone}</p>}
          </div>
          <p className="text-center text-base leading-snug font-semibold tracking-wide text-text uppercase md:ml-auto md:text-lg">
            {system}
            <br />
            <span className="text-ink-900">RapatKu SMAMITA</span>
          </p>
        </header>
        <div className="mt-6 print:mt-0">{children}</div>
      </div>
    </div>
  )
}

/** Kartu putih membulat di atas latar biru. */
export function PortalCard({ className, ...props }) {
  return <section className={cn('rounded-2xl bg-surface p-5 shadow-[0_10px_30px_-18px_rgb(10_40_80/0.5)] sm:p-6', className)} {...props} />
}

/** Satu butir "Informasi Kegiatan": label berpanah, nilai bergaris bawah biru. */
export function InfoItem({ label, children }) {
  return (
    <div>
      <dt className="flex items-center gap-1.5 text-[15px] font-medium text-text">
        <ChevronRight className="size-4 text-portal-600" aria-hidden /> {label}
      </dt>
      <dd className="mt-2 border-b-2 border-portal-600/70 px-3 pb-2 text-[13px] leading-relaxed text-text">{children}</dd>
    </div>
  )
}
