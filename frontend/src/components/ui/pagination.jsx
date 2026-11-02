import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from './button'
import { formatNumber } from '@/lib/format'

/** Paginasi untuk respons API ({ meta: { current_page, last_page, total, from, to } }). */
export function Pagination({ meta, onPageChange }) {
  if (!meta || meta.total === 0) return null
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3 text-[13px] text-muted">
      <span className="tabular">
        {formatNumber(meta.from)}–{formatNumber(meta.to)} dari {formatNumber(meta.total)}
      </span>
      <div className="flex items-center gap-1.5">
        <Button
          variant="outline"
          size="sm"
          disabled={meta.current_page <= 1}
          onClick={() => onPageChange(meta.current_page - 1)}
          aria-label="Halaman sebelumnya"
        >
          <ChevronLeft aria-hidden />
        </Button>
        <span className="tabular px-2">
          {meta.current_page} / {meta.last_page}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={meta.current_page >= meta.last_page}
          onClick={() => onPageChange(meta.current_page + 1)}
          aria-label="Halaman berikutnya"
        >
          <ChevronRight aria-hidden />
        </Button>
      </div>
    </div>
  )
}
