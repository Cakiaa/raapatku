import { useEffect, useState } from 'react'
import * as Popover from '@radix-ui/react-popover'
import { Check, ChevronsUpDown, X } from 'lucide-react'
import { useUserOptions } from '@/hooks/useUserOptions'
import { cn } from '@/lib/utils'

/** Pilih satu pengguna aktif dengan pencarian (pimpinan, moderator, notulis). */
export function UserCombobox({ value, onChange, selectedLabel, placeholder = 'Pilih pengguna', invalid, id, allowClear = false, ...aria }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [debounced, setDebounced] = useState('')
  const [label, setLabel] = useState(selectedLabel)
  const { data = [], isFetching } = useUserOptions(debounced, open)

  useEffect(() => setLabel(selectedLabel), [selectedLabel])
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 250)
    return () => clearTimeout(t)
  }, [q])

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <div className="relative">
        <Popover.Trigger
          id={id}
          type="button"
          aria-invalid={invalid || undefined}
          className={cn(
            'flex h-10 w-full items-center justify-between rounded-lg border border-line bg-surface px-3 text-left text-sm',
            'focus:border-cobalt-600 focus:ring-3 focus:ring-cobalt-100 focus:outline-none',
            invalid && 'border-danger-600',
          )}
          {...aria}
        >
          <span className={cn('truncate', !value && 'text-subtle')}>{value ? label ?? `#${value}` : placeholder}</span>
          <ChevronsUpDown className="size-4 shrink-0 text-subtle" aria-hidden />
        </Popover.Trigger>
        {allowClear && value && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="absolute top-1/2 right-8 rounded p-1 text-subtle hover:text-text"
            aria-label="Kosongkan pilihan"
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          className="z-50 w-[var(--radix-popover-trigger-width)] min-w-64 rounded-xl border border-line bg-surface p-1.5 shadow-lg shadow-ink-900/10"
        >
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Ketik nama atau NIP"
            aria-label="Cari pengguna"
            className="mb-1 h-9 w-full rounded-lg border border-line px-2.5 text-sm focus:border-cobalt-600 focus:outline-none"
          />
          <ul role="listbox" className="max-h-64 overflow-y-auto">
            {data.length === 0 && (
              <li className="px-2.5 py-3 text-center text-sm text-muted">{isFetching ? 'Mencari…' : 'Tidak ada pengguna aktif yang cocok.'}</li>
            )}
            {data.map((u) => (
              <li key={u.id} role="option" aria-selected={u.id === value}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(u.id)
                    setLabel(u.name)
                    setOpen(false)
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-paper"
                >
                  <Check className={cn('size-4 shrink-0 text-cobalt-600', u.id !== value && 'invisible')} aria-hidden />
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{u.name}</span>
                    <span className="block truncate text-xs text-muted">{[u.position, u.department].filter(Boolean).join(', ')}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
