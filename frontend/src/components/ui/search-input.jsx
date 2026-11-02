import { useEffect, useState } from 'react'
import { Search, X } from 'lucide-react'
import { cn } from '@/lib/utils'

/** Input pencarian dengan debounce agar tidak memanggil API pada setiap ketikan. */
export function SearchInput({ value, onChange, placeholder = 'Cari…', delay = 350, className, label = 'Cari' }) {
  const [text, setText] = useState(value ?? '')

  useEffect(() => setText(value ?? ''), [value])
  useEffect(() => {
    if (text === (value ?? '')) return
    const t = setTimeout(() => onChange(text), delay)
    return () => clearTimeout(t)
  }, [text]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={cn('relative', className)}>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle" aria-hidden />
      <input
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
        className="h-10 w-full rounded-lg border border-line bg-surface pr-8 pl-9 text-sm placeholder:text-subtle focus:border-cobalt-600 focus:outline-none focus:ring-3 focus:ring-cobalt-100"
      />
      {text && (
        <button
          type="button"
          onClick={() => {
            setText('')
            onChange('')
          }}
          className="absolute top-1/2 right-2 rounded p-1 text-subtle hover:text-text"
          aria-label="Hapus pencarian"
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  )
}
