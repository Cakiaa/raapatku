import { dateParts, isSameDayInTz } from '@/lib/format'
import { cn } from '@/lib/utils'

/**
 * Ubin tanggal bergaya kalender sobek. Pita atas emas menandai rapat hari ini.
 */
export function DateTile({ value, timeZone = 'Asia/Jakarta', className }) {
  const { day, month, weekday } = dateParts(value, timeZone)
  const today = isSameDayInTz(value, new Date(), timeZone)

  return (
    <div
      className={cn(
        'flex w-14 shrink-0 flex-col overflow-hidden rounded-[var(--radius-tile)] border text-center',
        today ? 'border-seal-600/40' : 'border-line',
        className,
      )}
      aria-hidden
    >
      <span className={cn('py-0.5 text-[11px] font-semibold', today ? 'bg-seal-600 text-white' : 'bg-ink-900 text-ink-200')}>
        {today ? 'Hari ini' : weekday}
      </span>
      <span className="tabular bg-surface pt-1 text-xl leading-6 font-bold text-text">{day}</span>
      <span className="bg-surface pb-1 text-[11px] text-muted">{month}</span>
    </div>
  )
}
