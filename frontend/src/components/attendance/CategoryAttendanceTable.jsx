import { Table, TD, TH, THead, TR } from '@/components/ui/table'
import { cn } from '@/lib/utils'

/** Kehadiran per kategori (Wakil Kepala Sekolah, Guru, Staf, Karyawan, …) dari `by_position` API. */
export function CategoryAttendanceTable({ rows = [] }) {
  if (!rows.length) return null
  return (
    <Table>
      <THead>
        <tr>
          <TH>Kategori</TH>
          <TH className="text-right">Diundang</TH>
          <TH className="text-right">Hadir</TH>
          <TH className="text-right">Terlambat</TH>
          <TH className="text-right">Izin/sakit</TH>
          <TH className="text-right">Tidak hadir</TH>
          <TH className="text-right">Kehadiran</TH>
        </tr>
      </THead>
      <tbody>
        {rows.map((c) => (
          <TR key={c.position}>
            <TD className="font-semibold">{c.position}</TD>
            <TD className="tabular text-right">{c.total}</TD>
            <TD className="tabular text-right">{c.attended}</TD>
            <TD className="tabular text-right">{c.late}</TD>
            <TD className="tabular text-right">{c.excused}</TD>
            <TD className={cn('tabular text-right', c.absent && 'font-semibold text-danger-600')}>{c.absent}</TD>
            <TD className="tabular text-right font-semibold">{c.rate === null ? '—' : `${c.rate}%`}</TD>
          </TR>
        ))}
      </tbody>
    </Table>
  )
}
