import { Card } from '@/components/ui/card'
import { Table, TD, TH, THead, TR } from '@/components/ui/table'
import { StatusBadge } from './StatusBadge'
import { formatTime } from '@/lib/format'

const ROLE_LABEL = { pimpinan: 'Pimpinan', moderator: 'Moderator', notulis: 'Notulis', peserta: null }
const METHOD_LABEL = { qr: 'Tautan/QR rapat', admin: 'Dicatat Admin', invitation_link: 'Tautan undangan (lama)', account: 'Akun' }

/** Daftar peserta + konfirmasi & kehadiran. Undangan dibagikan lewat satu tautan rapat (lihat ShareLinkCard). */
export function ParticipantsTab({ meeting }) {
  const tz = meeting.timezone
  const s = meeting.summary ?? {}

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          ['Diundang', s.participants],
          ['Akan hadir', s.confirmed_attending],
          ['Tidak dapat hadir', s.confirmed_not_attending],
          ['Sudah absen', s.attended],
          ['Belum absen', s.not_checked_in],
        ].map(([label, v]) => (
          <div key={label} className="rounded-xl border border-line bg-surface px-4 py-3">
            <p className="text-xs text-muted">{label}</p>
            <p className="tabular text-2xl font-bold">{v ?? 0}</p>
          </div>
        ))}
      </div>

      <Card>
        <Table>
          <THead>
            <tr>
              <TH>Peserta</TH>
              <TH>Konfirmasi</TH>
              <TH>Kehadiran</TH>
            </tr>
          </THead>
          <tbody>
            {meeting.participants.map((p) => (
              <TR key={p.id}>
                <TD>
                  <p className="font-semibold">{p.user.name}</p>
                  <p className="text-xs text-muted">
                    {[ROLE_LABEL[p.meeting_role], p.is_required ? 'Wajib' : 'Opsional', p.user.position].filter(Boolean).join(', ')}
                  </p>
                </TD>
                <TD>
                  <StatusBadge kind="confirmation" value={p.confirmation_status} />
                  {p.confirmation_note && <p className="mt-1 max-w-48 truncate text-xs text-muted" title={p.confirmation_note}>“{p.confirmation_note}”</p>}
                </TD>
                <TD>
                  <StatusBadge kind="attendance" value={p.attendance?.status ?? 'not_checked_in'} />
                  {p.attendance?.checked_in_at && (
                    <p className="tabular mt-1 text-xs text-muted">
                      {formatTime(p.attendance.checked_in_at, { timeZone: tz })}
                      {METHOD_LABEL[p.attendance.method] && ` · ${METHOD_LABEL[p.attendance.method]}`}
                    </p>
                  )}
                </TD>
              </TR>
            ))}
          </tbody>
        </Table>
      </Card>
    </div>
  )
}
