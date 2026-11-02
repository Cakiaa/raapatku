import { cn } from '@/lib/utils'

export function Table({ className, children }) {
  return (
    <div className="overflow-x-auto">
      <table className={cn('w-full border-collapse text-sm', className)}>{children}</table>
    </div>
  )
}

export function THead({ children }) {
  return <thead className="border-y border-line bg-paper/60 text-left text-xs text-muted">{children}</thead>
}

export function TH({ className, ...props }) {
  return <th scope="col" className={cn('px-4 py-2.5 font-semibold whitespace-nowrap first:pl-5 last:pr-5', className)} {...props} />
}

export function TR({ className, ...props }) {
  return <tr className={cn('border-b border-line last:border-0 hover:bg-paper/50', className)} {...props} />
}

export function TD({ className, ...props }) {
  return <td className={cn('px-4 py-3 align-middle first:pl-5 last:pr-5', className)} {...props} />
}
