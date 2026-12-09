import { CalendarPlus, ExternalLink } from 'lucide-react'
import { Letterhead, SignatureBlock, placeDate } from '@/components/documents/LetterParts'
import { formatDate, formatTimeRange } from '@/lib/format'
import { downloadIcs } from '@/lib/ics'
import { cn } from '@/lib/utils'

/** Agenda bebas-teks → daftar butir. Penomoran/bullet bawaan pengguna dibuang agar tidak ganda. */
function agendaItems(text = '') {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/^\s*(?:\d+[.)]|[-•*])\s*/, '').trim()).filter(Boolean)
  if (lines.length > 1) return lines
  // Satu baris "Pembukaan. Pembahasan. Penutup." juga dipecah per kalimat.
  const sentences = (lines[0] ?? '').split(/(?<=\.)\s+(?=[A-Z0-9])/).map((s) => s.replace(/\.$/, '').trim()).filter(Boolean)
  return sentences.length > 1 ? sentences : lines
}

function Row({ label, children }) {
  return (
    <tr className="align-top">
      <th scope="row" className="w-[6.5rem] py-1 pr-2 text-left font-normal whitespace-nowrap text-muted">{label}</th>
      <td className="py-1 pr-1.5 text-muted" aria-hidden>:</td>
      <td className="py-1 font-semibold">{children}</td>
    </tr>
  )
}

/**
 * Undangan rapat bergaya surat dinas: kop, nomor & perihal, alamat tujuan, isi, rincian acara, dan tanda tangan.
 * recipient = nama peserta yang dipilih (opsional) agar "Kepada Yth." menjadi personal.
 */
export function InvitationLetter({ data, recipient, shareUrl }) {
  const m = data.meeting
  const tz = m.timezone
  const cancelled = m.status === 'cancelled'
  const place = [m.room, m.location].filter(Boolean).join(', ')
  const items = agendaItems(m.agenda)
  const letter = data.letter
  const { opening, closing } = letter

  return (
    <article
      aria-label={`Surat undangan ${m.title}`}
      className={cn(
        'relative overflow-hidden rounded-2xl border bg-surface shadow-[0_18px_40px_-24px_rgb(20_40_75/0.45)]',
        'print:rounded-none print:border-0 print:shadow-none',
        cancelled ? 'border-danger-600/30' : 'border-line',
      )}
    >
      {/* Pita emas di tepi atas, seperti map undangan resmi. */}
      <div className="h-1.5 bg-seal-600 print:hidden" aria-hidden />

      <div className="px-5 pt-5 pb-6 sm:px-8 sm:pt-7 print:p-0">
        <Letterhead letter={letter} title="Surat Undangan" />

        {/* Nomor, sifat, lampiran, perihal, tanggal */}
        <div className="mt-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-2 text-[13px] print:text-sm">
          <table>
            <tbody>
              <tr><td className="pr-2 text-muted print:text-black">Nomor</td><td className="pr-1.5 text-muted">:</td><td className="tabular font-semibold">{letter.number}</td></tr>
              <tr><td className="pr-2 text-muted print:text-black">Sifat</td><td className="pr-1.5 text-muted">:</td><td>{letter.nature}</td></tr>
              <tr><td className="pr-2 text-muted print:text-black">Lampiran</td><td className="pr-1.5 text-muted">:</td><td>{letter.attachment}</td></tr>
              <tr className="align-top"><td className="pr-2 text-muted print:text-black">Perihal</td><td className="pr-1.5 text-muted">:</td><td className="font-semibold">Undangan {m.category_label}</td></tr>
            </tbody>
          </table>
          {m.issued_at && <p className="tabular text-muted print:text-black">{placeDate(letter, m.issued_at, tz)}</p>}
        </div>

        {/* Tujuan */}
        <div className="mt-5 text-sm leading-6">
          <p>Kepada Yth.</p>
          <p className="font-bold">{recipient ? `Bapak/Ibu ${recipient}` : 'Bapak/Ibu Peserta Rapat'}</p>
          <p>di tempat</p>
        </div>

        {/* Isi */}
        <div className="mt-5 space-y-3 text-sm leading-6">
          {opening && <p className="italic">{opening}</p>}
          <p>Dengan hormat,</p>
          <p>
            Sehubungan dengan <span className="font-semibold">{m.title}</span>, kami mengundang Bapak/Ibu untuk hadir pada
            {' '}{m.category_label.toLowerCase()} yang akan dilaksanakan pada:
          </p>
        </div>

        <div className={cn('relative mt-3 rounded-xl border border-line bg-paper px-4 py-3 print:border-0 print:bg-transparent print:px-6 print:py-0', cancelled && 'opacity-70')}>
          <table className="w-full text-sm">
            <tbody>
              <Row label="Hari, tanggal">{formatDate(m.start_at, { timeZone: tz })}</Row>
              <Row label="Waktu"><span className="tabular">{formatTimeRange(m.start_at, m.end_at, tz)}</span></Row>
              {m.type !== 'online' && place && <Row label="Tempat">{place}</Row>}
              {m.type !== 'offline' && (
                <Row label={m.type === 'hybrid' ? 'Daring' : 'Tempat'}>
                  {m.online_link ? (
                    <a href={m.online_link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-cobalt-600 underline-offset-2 hover:underline">
                      {m.online_platform || 'Tautan rapat online'} <ExternalLink className="size-3.5" aria-hidden />
                    </a>
                  ) : (m.online_platform || 'Daring')}
                </Row>
              )}
              <Row label="Acara">
                {items.length > 1 ? (
                  <ol className="list-decimal space-y-0.5 pl-4 font-normal">{items.map((it, i) => <li key={i}>{it}</li>)}</ol>
                ) : (
                  <span className="font-normal whitespace-pre-line">{m.agenda}</span>
                )}
              </Row>
              {m.description && <Row label="Keterangan"><span className="font-normal whitespace-pre-line">{m.description}</span></Row>}
            </tbody>
          </table>
          {cancelled && (
            <div className="pointer-events-none absolute inset-0 grid place-items-center" aria-hidden>
              <span className="-rotate-12 rounded-md border-[3px] border-danger-600 px-4 py-1 text-2xl font-extrabold tracking-widest text-danger-600">DIBATALKAN</span>
            </div>
          )}
        </div>

        {cancelled && (
          <p role="alert" className="mt-3 rounded-lg bg-danger-50 px-3 py-2 text-[13px] text-danger-600">
            Rapat ini dibatalkan{m.cancel_reason ? `: ${m.cancel_reason}` : '.'}
          </p>
        )}

        {m.notes && (
          <p className="mt-4 rounded-lg border-l-[3px] border-seal-600 bg-seal-50 px-3 py-2 text-[13px] leading-6 text-seal-700 whitespace-pre-line">
            <span className="font-semibold">Catatan: </span>{m.notes}
          </p>
        )}

        <div className="mt-4 space-y-3 text-sm leading-6">
          <p>
            Mengingat pentingnya acara tersebut, kami mengharapkan kehadiran Bapak/Ibu tepat waktu. Atas perhatian dan kehadirannya,
            kami ucapkan terima kasih.
          </p>
          {closing && <p className="italic">{closing}</p>}
        </div>

        <div className="mt-6">
          <SignatureBlock letter={letter} />
        </div>
      </div>

      {!cancelled && (
        <footer className="flex items-center justify-between gap-3 border-t border-dashed border-line-strong px-5 py-3 sm:px-8 print:hidden">
          <button
            type="button"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-text"
            onClick={() => downloadIcs({
              uid: `${m.code}-rapatku`, title: m.title, start: m.start_at, end: m.end_at,
              location: m.type === 'online' ? m.online_link : place, description: m.agenda, url: shareUrl,
            })}
          >
            <CalendarPlus className="size-4" aria-hidden /> Simpan ke kalender
          </button>
          <span className="text-xs text-subtle">Formulir absen ada di atas ↑</span>
        </footer>
      )}
    </article>
  )
}
