import { useEffect, useRef } from 'react'
import { Textarea } from '@/components/ui/textarea'

/** Textarea yang tumbuh mengikuti isi — nyaman untuk menulis notulensi panjang. */
export function AutoGrowTextarea({ value, onChange, minRows = 3, ...props }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  }, [value])
  return <Textarea ref={ref} rows={minRows} value={value ?? ''} onChange={(e) => onChange(e.target.value)} className="resize-none overflow-hidden" {...props} />
}
