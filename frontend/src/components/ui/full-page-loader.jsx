export function FullPageLoader({ label = 'Memuat…' }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-paper" role="status" aria-live="polite">
      <div className="flex flex-col items-center gap-3">
        <span className="size-8 animate-spin rounded-full border-[3px] border-line border-t-ink-900" aria-hidden />
        <p className="text-sm text-muted">{label}</p>
      </div>
    </div>
  )
}
