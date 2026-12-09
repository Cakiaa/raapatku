import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Printer } from 'lucide-react'
import { attendanceApi } from '@/api/attendanceApi'
import { errorMessage } from '@/api/axios'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { ErrorState } from '@/components/ui/states'
import { Letterhead, SignatureBlock, placeDate } from '@/components/documents/LetterParts'
import { SignatureImage } from '@/components/attendance/SignaturePad'
import { formatDate, formatTimeRange } from '@/lib/format'
import { cn } from '@/lib/utils'

const STATUS_LABEL = { not_checked_in: 'Belum absen', present: 'Hadir', late: 'Terlambat', excused: 'Izin', sick: 'Sakit', absent: 'Tidak hadir' }

function Info({ label, children }) {
  return (
    <tr className="align-top">
      <td className="w-36 py-0.5 pr-2">{label}</td>
      <td className="py-0.5 pr-1.5">:</td>
      <td className="py-0.5 font-semibold">{children}</td>
    </tr>
  )
}

/**
 * Daftar hadir rapat siap cetak (A4). Mode "terisi" memuat jam & status absen dari aplikasi;
 * mode "kosong" untuk tanda tangan basah. Tanda tangan digital (dibubuhkan saat absen mandiri) tampil di mode terisi. Kolom tanda tangan berselang-seling kiri/kanan seperti daftar hadir dinas.
 */
export default function AttendanceSheetPage() {
  const { id } = useParams()
  const backTo = useLocation().state?.from
  const [blank, setBlank] = useState(false)
  const query = useQuery({ queryKey: ['attendance-sheet', id], queryFn: () => attendanceApi.sheet(id) })

  if (query.isPending) {
    return (
      <div className="mx-auto max-w-4xl space-y-4 p-6">
        <Skeleton className="h-24" />
        <Skeleton className="h-96" />
      </div>
    )
  }
  if (query.isError) {
    return (
      <div className="mx-auto max-w-xl p-6">
        <ErrorState title="Daftar hadir tidak dapat dimuat" message={errorMessage(query.error)} onRetry={query.refetch} />
      </div>
    )
  }

  const { letter, meeting: m, rows, recap } = query.data
  const tz = m.timezone
  const place = m.type === 'online' ? `Daring (${m.online_platform || 'online'})` : m.type === 'hybrid' ? `${m.place ?? '-'} / daring` : (m.place ?? '-')
  const excused = (recap.by_status.excused ?? 0) + (recap.by_status.sick ?? 0)
  const notPresent = (recap.by_status.absent ?? 0) + (recap.by_status.not_checked_in ?? 0)

  return (
    <div className="min-h-dvh bg-paper print:min-h-0 print:bg-white">
      {/* Bilah alat (tidak ikut tercetak) */}
      <div className="sticky top-0 z-10 border-b border-line bg-surface/95 backdrop-blur print:hidden">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-3 px-4 py-3">
          <Button variant="ghost" size="sm" asChild>
            <Link to={backTo ?? `/meetings/${m.id}?tab=attendance`}><ArrowLeft aria-hidden /> Kembali</Link>
          </Button>
          <p className="min-w-0 flex-1 truncate text-sm font-semibold">Daftar hadir · {m.title}</p>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={blank} onChange={(e) => setBlank(e.target.checked)} className="size-4 accent-cobalt-600" />
            Formulir kosong (tanda tangan manual)
          </label>
          <Button size="sm" onClick={() => window.print()}><Printer aria-hidden /> Cetak / simpan PDF</Button>
        </div>
      </div>

      <article className="mx-auto my-6 max-w-4xl bg-white px-6 py-8 text-[13px] text-black shadow-sm ring-1 ring-line sm:px-12 print:m-0 print:max-w-none print:p-0 print:shadow-none print:ring-0">
        <Letterhead letter={letter} />

        <h1 className="mt-5 text-center text-base font-extrabold tracking-wide uppercase underline underline-offset-4">Daftar Hadir</h1>
        <p className="text-center text-[12px]">Nomor: {letter.number}</p>

        <table className="mt-4">
          <tbody>
            <Info label="Acara">{m.title}</Info>
            <Info label="Jenis rapat">{m.category_label}</Info>
            <Info label="Hari, tanggal">{formatDate(m.start_at, { timeZone: tz })}</Info>
            <Info label="Waktu">{formatTimeRange(m.start_at, m.end_at, tz)}</Info>
            <Info label="Tempat">{place}</Info>
            {m.leader && <Info label="Pimpinan rapat">{m.leader}</Info>}
            {m.minute_taker && <Info label="Notulis">{m.minute_taker}</Info>}
          </tbody>
        </table>

        <table className="mt-4 w-full border-collapse border border-black text-[12px]">
          <thead className="bg-ink-200/60 print:bg-[#e5e7eb]">
            <tr>
              <th className="w-9 border border-black px-1 py-1.5">No</th>
              <th className="border border-black px-2 py-1.5 text-left">Nama</th>
              <th className="w-32 border border-black px-2 py-1.5 text-left">Jabatan</th>
              {!blank && <th className="w-16 border border-black px-1 py-1.5">Jam</th>}
              <th className={cn('border border-black px-2 py-1.5', blank ? 'w-28' : 'w-24')}>Keterangan</th>
              <th className="w-44 border border-black px-2 py-1.5">Tanda tangan</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const n = i + 1
              const status = r.status === 'not_checked_in' ? '' : STATUS_LABEL[r.status]
              return (
                <tr key={r.participant_id} className="break-inside-avoid">
                  <td className="border border-black px-1 py-2 text-center align-middle">{n}</td>
                  <td className="border border-black px-2 py-2 align-middle font-medium">{r.name}</td>
                  <td className="border border-black px-2 py-2 align-middle">{r.position ?? '-'}</td>
                  {!blank && <td className="border border-black px-1 py-2 text-center align-middle tabular-nums">{r.time ?? ''}</td>}
                  <td className="border border-black px-2 py-2 text-center align-middle">{blank ? '' : status}</td>
                  {/* Nomor tanda tangan berselang: ganjil di kiri, genap di kanan. */}
                  <td className="relative h-11 border border-black px-2 py-1 align-top text-[11px]">
                    <span className={cn('block', n % 2 === 0 && 'pl-[45%]')}>{n}.</span>
                    {!blank && r.signature && (
                      <SignatureImage
                        path={r.signature}
                        title={`Tanda tangan ${r.name}`}
                        className={cn('absolute top-0.5 h-10 w-[52%]', n % 2 === 0 ? 'right-1' : 'left-4')}
                      />
                    )}
                  </td>
                </tr>
              )
            })}
            {rows.length === 0 && (
              <tr><td colSpan={blank ? 5 : 6} className="border border-black px-2 py-6 text-center">Belum ada peserta.</td></tr>
            )}
          </tbody>
        </table>

        {!blank && (
          <table className="mt-3 text-[12px]">
            <tbody>
              <tr><td className="pr-2">Jumlah undangan</td><td className="pr-1.5">:</td><td className="font-semibold">{recap.total} orang</td></tr>
              <tr><td className="pr-2">Hadir</td><td className="pr-1.5">:</td><td className="font-semibold">{recap.attended} orang{recap.by_status.late ? ` (${recap.by_status.late} terlambat)` : ''}</td></tr>
              <tr><td className="pr-2">Izin / sakit</td><td className="pr-1.5">:</td><td className="font-semibold">{excused} orang</td></tr>
              <tr><td className="pr-2">Tidak hadir / belum absen</td><td className="pr-1.5">:</td><td className="font-semibold">{notPresent} orang</td></tr>
            </tbody>
          </table>
        )}

        <div className="mt-8 grid grid-cols-2 gap-6 break-inside-avoid">
          <div className="text-center text-sm leading-6">
            {m.leader && m.leader !== letter.signer?.name && (
              <>
                <p>&nbsp;</p>
                <p>Mengetahui,</p>
                <p>Pimpinan Rapat</p>
                <div className="h-20" aria-hidden />
                <p className="font-bold underline underline-offset-4">{m.leader}</p>
              </>
            )}
          </div>
          <div>
            <p className="text-center text-sm leading-6">{placeDate(letter, m.start_at, tz)}</p>
            <SignatureBlock letter={letter} greeting="" />
          </div>
        </div>

        <p className="mt-8 text-[10px] text-gray-500">
          Dicetak dari RapatKu · {m.code}
        </p>
      </article>
    </div>
  )
}
