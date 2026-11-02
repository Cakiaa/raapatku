import { useEffect, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { QRCodeSVG } from 'qrcode.react'
import { toast } from 'sonner'
import { CheckCircle2, Clock, KeyRound, LogIn, Printer, QrCode, XCircle } from 'lucide-react'
import { meetingLinkApi } from '@/api/meetingLinkApi'
import { errorMessage } from '@/api/axios'
import { BrandMark } from '@/components/layout/BrandMark'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { InvitationLetter } from '@/components/meetings/InvitationLetter'
import { formatDate, formatTime } from '@/lib/format'
import { cn } from '@/lib/utils'

const ATTEND_LABEL = { not_checked_in: 'Belum absen', present: 'Hadir', late: 'Terlambat', excused: 'Izin', sick: 'Sakit', absent: 'Tidak hadir' }
const CONFIRM_LABEL = { pending: 'Belum konfirmasi', attending: 'Akan hadir', not_attending: 'Tidak dapat hadir', tentative: 'Belum dapat memastikan' }

// Pilihan nama (localStorage) dan kode verifikasi (sessionStorage, hilang saat tab ditutup) diingat per tautan.
const choiceKey = (token) => `rapatku:meeting-link:${token}`
const codeKey = (token, pid) => `rapatku:meeting-code:${token}:${pid}`
function read(storage, key) {
  try {
    return storage.getItem(key) ?? ''
  } catch {
    return ''
  }
}
function write(storage, key, value) {
  try {
    if (value) storage.setItem(key, value)
    else storage.removeItem(key)
  } catch {
    // Penyimpanan diblokir (mode privat): cukup tidak diingat.
  }
}

/**
 * Tautan/QR undangan rapat dari Admin (sama untuk semua peserta, tanpa login).
 * Peserta memilih namanya → kode verifikasi (NIP / 4 digit No. HP) → konfirmasi kehadiran & absen.
 * ?cetak=1 membuka dialog cetak (dipakai tombol "Cetak undangan" Admin).
 */
export default function MeetingLinkPage() {
  const { token } = useParams()
  const [search] = useSearchParams()
  const [participantId, setParticipantId] = useState(() => read(localStorage, choiceKey(token)))
  const query = useQuery({ queryKey: ['meeting-link', token], queryFn: () => meetingLinkApi.show(token), retry: false })

  const printed = useRef(false)
  useEffect(() => {
    if (query.data && search.get('cetak') === '1' && !printed.current) {
      printed.current = true
      setTimeout(() => window.print(), 400)
    }
  }, [query.data, search])

  const choose = (value) => {
    setParticipantId(value)
    write(localStorage, choiceKey(token), value)
  }

  if (query.isPending) {
    return (
      <Shell>
        <div className="space-y-4" role="status" aria-label="Memuat undangan">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-48 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      </Shell>
    )
  }

  if (query.isError) {
    const res = query.error?.response
    return (
      <Shell>
        <div className="rounded-2xl border border-line bg-surface p-6 text-center">
          <XCircle className="mx-auto size-10 text-danger-600" aria-hidden />
          <h1 className="mt-3 text-lg font-bold">{res?.status === 404 ? 'Undangan tidak ditemukan' : 'Undangan tidak dapat dimuat'}</h1>
          <p className="mt-2 text-sm text-muted">{errorMessage(query.error)}</p>
          {!res || res.status >= 500 ? (
            <Button className="mt-5" variant="outline" onClick={() => query.refetch()}>Coba lagi</Button>
          ) : null}
        </div>
      </Shell>
    )
  }

  const d = query.data
  const m = d.meeting
  const tz = m.timezone
  const cancelled = m.status === 'cancelled'
  const shareUrl = `${window.location.origin}/rapat/${token}`
  const chosen = d.participants.find((p) => String(p.id) === String(participantId))

  return (
    <Shell institution={d.institution_name}>
      <div className="mb-3 flex justify-end print:hidden">
        <Button size="sm" variant="outline" onClick={() => window.print()}><Printer aria-hidden /> Cetak / simpan PDF</Button>
      </div>

      <InvitationLetter data={d} recipient={chosen?.name} shareUrl={shareUrl} />

      {!cancelled && (
        <section className="mt-5 rounded-2xl border border-line bg-surface p-5 print:hidden">
          <h2 className="flex items-center gap-2 font-bold"><QrCode className="size-5" aria-hidden /> Konfirmasi & absen rapat</h2>
          <p className="mt-1 text-[13px] text-muted">Pilih nama Anda. Konfirmasi rencana kehadiran sebelum rapat, lalu tekan <span className="font-semibold">Absen sekarang</span> saat di lokasi.</p>
          <label htmlFor="participant" className="mt-4 block text-[13px] font-semibold">Nama peserta</label>
          <Select id="participant" className="mt-1.5" value={chosen ? participantId : ''} onChange={(e) => choose(e.target.value)}>
            <option value="">— Pilih nama Anda —</option>
            {d.participants.map((p) => (
              <option key={p.id} value={p.id}>{p.position ? `${p.name} — ${p.position}` : p.name}</option>
            ))}
          </Select>
          {d.participants.length === 0 && <p className="mt-2 text-xs text-muted">Daftar peserta belum diisi Admin.</p>}
          {chosen && <Participant key={chosen.id} token={token} participant={chosen} tz={tz} lateAfter={d.late_after} />}
          <div className="mt-5 flex flex-col items-center border-t border-dashed border-line-strong pt-5 text-center">
            <QRCodeSVG value={shareUrl} size={180} level="M" marginSize={2} className="h-auto w-full max-w-44 rounded-lg bg-white" title="QR absen rapat" />
            <p className="mt-2 text-xs text-muted">Peserta lain dapat memindai QR ini untuk membuka undangan & absen di ponselnya sendiri.</p>
          </div>
        </section>
      )}
    </Shell>
  )
}

/** Kode verifikasi, konfirmasi kehadiran, dan absen untuk peserta yang dipilih. */
function Participant({ token, participant, tz, lateAfter }) {
  const qc = useQueryClient()
  const key = ['meeting-link', token, 'participant', String(participant.id)]
  const [code, setCode] = useState(() => read(sessionStorage, codeKey(token, participant.id)))
  const [note, setNote] = useState('')
  const query = useQuery({ queryKey: key, queryFn: () => meetingLinkApi.status(token, participant.id), retry: false })

  const onSaved = (r) => {
    toast.success(r.message)
    qc.setQueryData(key, r.data)
    write(sessionStorage, codeKey(token, participant.id), code)
  }
  const onError = (e) => {
    toast.error(errorMessage(e))
    query.refetch()
  }
  const confirm = useMutation({ mutationFn: (status) => meetingLinkApi.confirm(token, participant.id, { status, note: note || null, code: code || null }), onSuccess: onSaved, onError })
  const checkIn = useMutation({ mutationFn: () => meetingLinkApi.checkIn(token, participant.id, code), onSuccess: onSaved, onError })

  if (query.isPending) return <Skeleton className="mt-4 h-40 rounded-xl" />
  if (query.isError) return <p className="mt-4 text-sm text-danger-600">{errorMessage(query.error)}</p>

  const s = query.data
  const p = s.participant
  const win = s.attendance_window
  const attended = ['present', 'late'].includes(p.attendance_status)
  const codeMissing = s.needs_code && !code.trim()

  return (
    <div className="mt-4 space-y-4">
      {s.needs_code && !attended && (
        <div>
          <label htmlFor="code" className="flex items-center gap-1.5 text-[13px] font-semibold"><KeyRound className="size-4" aria-hidden /> Kode verifikasi</label>
          <Input
            id="code"
            className="mt-1.5"
            inputMode="numeric"
            autoComplete="off"
            maxLength={30}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="NIP / nomor induk, atau 4 digit terakhir No. HP"
          />
          <p className="mt-1 text-xs text-muted">Untuk memastikan absen dilakukan oleh pemilik nama.</p>
        </div>
      )}

      {/* Konfirmasi kehadiran (RSVP) */}
      {!attended && (
        <div className="rounded-xl border border-line p-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-bold">Rencana kehadiran</h3>
            <span className="text-xs font-semibold text-muted">{CONFIRM_LABEL[p.confirmation_status]}</span>
          </div>
          {s.confirmation.open ? (
            <>
              <p className="mt-1 text-xs text-muted">
                Paling lambat {formatDate(s.confirmation.deadline, { timeZone: tz, weekday: false })} pukul {formatTime(s.confirmation.deadline, { timeZone: tz })}.
              </p>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                {[
                  ['attending', 'Akan hadir'],
                  ['not_attending', 'Tidak dapat hadir'],
                  ...(s.confirmation.allow_tentative ? [['tentative', 'Belum pasti']] : []),
                ].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    disabled={confirm.isPending || codeMissing}
                    onClick={() => confirm.mutate(value)}
                    aria-pressed={p.confirmation_status === value}
                    className={cn(
                      'flex h-11 items-center justify-center gap-1.5 rounded-lg border px-3 text-sm font-semibold transition-colors disabled:opacity-50',
                      p.confirmation_status === value ? 'border-ink-900 bg-ink-900 text-white' : 'border-line hover:border-line-strong hover:bg-paper',
                    )}
                  >
                    {p.confirmation_status === value && <CheckCircle2 className="size-4" aria-hidden />} {label}
                  </button>
                ))}
              </div>
              <Textarea className="mt-2" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Catatan untuk Admin (opsional), mis. alasan tidak hadir" aria-label="Catatan" />
            </>
          ) : (
            <p className="mt-1 text-xs text-muted">Batas waktu konfirmasi sudah lewat.</p>
          )}
        </div>
      )}

      {/* Absen */}
      {attended ? (
        <div className="rounded-xl border border-ok-600/30 bg-ok-50 p-4 text-center">
          <CheckCircle2 className="mx-auto size-10 text-ok-600" aria-hidden />
          <p className="mt-2 font-bold text-ok-600">{p.name} sudah tercatat hadir</p>
          <p className="tabular text-sm text-muted">Pukul {formatTime(p.checked_in_at, { timeZone: tz })}{p.attendance_status === 'late' && ' (terlambat)'}</p>
        </div>
      ) : p.attendance_status !== 'not_checked_in' ? (
        <p className="text-sm text-muted">Kehadiran {p.name} dicatat Admin sebagai {ATTEND_LABEL[p.attendance_status].toLowerCase()}.</p>
      ) : (
        <div>
          <p className="flex items-center gap-1.5 text-[13px] text-muted">
            <Clock className="size-4 shrink-0" aria-hidden />
            {win.state === 'open' && `Absen dibuka sampai ${formatTime(win.closes_at, { timeZone: tz })}. Setelah ${formatTime(lateAfter, { timeZone: tz })} tercatat terlambat.`}
            {win.state === 'not_open' && `Absen dibuka ${formatDate(win.opens_at, { timeZone: tz, weekday: false })} pukul ${formatTime(win.opens_at, { timeZone: tz })}.`}
            {win.state === 'closed' && 'Absen sudah ditutup. Hubungi Admin bila Anda hadir.'}
          </p>
          {s.device_used_by_other && (
            <p className="mt-2 rounded-lg bg-warn-50 px-3 py-2 text-xs text-warn-600">Perangkat ini sudah dipakai absen untuk peserta lain. Gunakan ponsel Anda sendiri.</p>
          )}
          <Button
            size="lg"
            className="mt-3 h-12 w-full text-base"
            disabled={!s.can_check_in || codeMissing || s.device_used_by_other}
            loading={checkIn.isPending}
            onClick={() => checkIn.mutate()}
          >
            {!checkIn.isPending && <LogIn aria-hidden />} Absen sekarang
          </Button>
        </div>
      )}
    </div>
  )
}

function Shell({ institution, children }) {
  return (
    <div className="min-h-dvh bg-paper print:min-h-0 print:bg-white">
      <header className="border-b-2 border-seal-600 bg-linear-to-r from-ink-900 to-ink-700 text-white print:hidden">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-3.5">
          <BrandMark className="size-11 shrink-0 drop-shadow-[0_0_1.5px_rgb(255_255_255/0.7)]" />
          <div className="min-w-0">
            <p className="text-[15px] leading-tight font-bold">Undangan rapat</p>
            <p className="truncate text-xs text-ink-300">{institution ?? 'RapatKu'}</p>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 pt-6 pb-12 print:max-w-none print:p-0">{children}</main>
    </div>
  )
}
