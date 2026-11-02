import { AlertCircle } from 'lucide-react'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

/**
 * Sembilan statistik dikelompokkan menurut maknanya, bukan sembilan kartu identik:
 * rapat, kehadiran hari ini, dan hal yang perlu ditindaklanjuti.
 */
export function StatGroups({ stats }) {
  const groups = [
    {
      title: 'Rapat',
      items: [
        { label: 'Total', value: stats.total_meetings },
        { label: 'Hari ini', value: stats.today_meetings, highlight: stats.today_meetings > 0 },
        { label: 'Mendatang', value: stats.upcoming_meetings },
        { label: 'Selesai', value: stats.completed_meetings },
      ],
    },
    {
      title: 'Kehadiran peserta wajib hari ini',
      items: [
        { label: 'Diundang', value: stats.required_participants_today },
        { label: 'Hadir', value: stats.attended_today },
        { label: 'Belum check-in', value: stats.not_checked_in_today },
      ],
    },
    {
      title: 'Perlu tindakan',
      items: [
        { label: 'Notulensi menunggu', value: stats.minutes_pending_approval, attention: stats.minutes_pending_approval > 0 },
        { label: 'Tindak lanjut terlambat', value: stats.overdue_follow_ups, danger: stats.overdue_follow_ups > 0 },
      ],
    },
  ]

  return (
    <div className="grid gap-4 xl:grid-cols-[1.35fr_1fr_1fr]">
      {groups.map((group) => (
        <section key={group.title} className="rounded-xl border border-line bg-surface shadow-raised" aria-label={group.title}>
          <h2 className="px-4 pt-3 text-[13px] font-semibold text-muted">{group.title}</h2>
          <dl
            className={cn(
              'grid divide-line',
              group.items.length === 4 && 'grid-cols-2 sm:grid-cols-4 sm:divide-x',
              group.items.length === 3 && 'grid-cols-3 divide-x',
              group.items.length === 2 && 'grid-cols-2 divide-x',
            )}
          >
            {group.items.map((item) => (
              <Stat key={item.label} {...item} />
            ))}
          </dl>
        </section>
      ))}
    </div>
  )
}

function Stat({ label, value, highlight, attention, danger }) {
  return (
    <div className="flex h-full min-w-0 flex-col justify-between gap-1 px-4 pt-2 pb-4">
      <dt className="text-xs leading-4 text-muted">{label}</dt>
      <dd
        className={cn(
          'tabular flex items-center gap-1.5 text-[28px] leading-9 font-bold tracking-tight',
          highlight || attention ? 'text-seal-700' : danger ? 'text-danger-600' : 'text-text',
        )}
      >
        {formatNumber(value)}
        {(attention || danger) && <AlertCircle className="size-4" aria-label="perlu perhatian" />}
      </dd>
    </div>
  )
}
