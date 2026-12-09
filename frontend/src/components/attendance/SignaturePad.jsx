import { useEffect, useRef, useState } from 'react'
import { Eraser } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** Kanvas tanda tangan (sama dengan SIGNATURE_BOX di backend). Disimpan sebagai path SVG "M x yL x y…". */
export const SIGNATURE_WIDTH = 400
export const SIGNATURE_HEIGHT = 150
const MIN_POINTS = 8

/** Tanda tangan valid secara kasar (validasi penuh di server). */
function usable(strokes) {
  const points = strokes.flat()
  if (points.length < MIN_POINTS) return false
  const xs = points.map((p) => p[0])
  const ys = points.map((p) => p[1])
  return Math.max(...xs) - Math.min(...xs) >= 20 || Math.max(...ys) - Math.min(...ys) >= 20
}

function toPath(strokes) {
  return strokes
    .filter((s) => s.length)
    .map((s) => s.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join(''))
    .join('')
}

/**
 * Kotak tanda tangan digital untuk absen (mouse, jari, atau stylus).
 * onChange(path | null): null bila kosong / terlalu kecil.
 */
export function SignaturePad({ onChange, disabled = false, className, id }) {
  const canvas = useRef(null)
  const strokes = useRef([])
  const drawing = useRef(false)
  const [empty, setEmpty] = useState(true)

  // Kanvas mengikuti lebar kotak; resolusi mengikuti layar agar garis tajam.
  useEffect(() => {
    const el = canvas.current
    const resize = () => {
      const ratio = window.devicePixelRatio || 1
      el.width = Math.round(el.clientWidth * ratio)
      el.height = Math.round(el.clientHeight * ratio)
      redraw()
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  function redraw() {
    const el = canvas.current
    const ctx = el.getContext('2d')
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, el.width, el.height)
    ctx.scale(el.width / SIGNATURE_WIDTH, el.height / SIGNATURE_HEIGHT)
    ctx.lineWidth = 3
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#0b1220'
    for (const s of strokes.current) {
      ctx.beginPath()
      s.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
      if (s.length === 1) ctx.lineTo(s[0][0] + 0.1, s[0][1])
      ctx.stroke()
    }
  }

  function point(e) {
    const r = canvas.current.getBoundingClientRect()
    const clamp = (v, max) => Math.min(max, Math.max(0, Math.round(v)))
    return [clamp(((e.clientX - r.left) / r.width) * SIGNATURE_WIDTH, SIGNATURE_WIDTH), clamp(((e.clientY - r.top) / r.height) * SIGNATURE_HEIGHT, SIGNATURE_HEIGHT)]
  }

  function emit() {
    setEmpty(strokes.current.length === 0)
    onChange?.(usable(strokes.current) ? toPath(strokes.current) : null)
  }

  const down = (e) => {
    if (disabled) return
    e.preventDefault()
    canvas.current.setPointerCapture(e.pointerId)
    drawing.current = true
    strokes.current.push([point(e)])
    redraw()
  }
  const move = (e) => {
    if (!drawing.current) return
    const stroke = strokes.current.at(-1)
    const [x, y] = point(e)
    const [lx, ly] = stroke.at(-1)
    if (Math.abs(x - lx) + Math.abs(y - ly) < 2) return // titik terlalu rapat: hemat ukuran data
    stroke.push([x, y])
    redraw()
  }
  const up = () => {
    if (!drawing.current) return
    drawing.current = false
    emit()
  }
  const clear = () => {
    strokes.current = []
    redraw()
    emit()
  }

  return (
    <div className={cn('space-y-2', className)}>
      <div className={cn('relative rounded-xl border-2 border-dashed border-line-strong bg-white', disabled && 'opacity-50')}>
        <canvas
          id={id}
          ref={canvas}
          role="img"
          aria-label="Kotak tanda tangan. Gambar tanda tangan Anda dengan jari atau mouse."
          className="block aspect-[8/3] w-full touch-none cursor-crosshair rounded-xl"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        />
        {empty && <span className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-muted">Tanda tangan di sini</span>}
        <span className="pointer-events-none absolute right-6 bottom-6 left-6 border-b border-line" aria-hidden />
      </div>
      <div className="flex justify-end">
        <Button type="button" size="sm" variant="ghost" onClick={clear} disabled={disabled || empty}>
          <Eraser aria-hidden /> Ulangi
        </Button>
      </div>
    </div>
  )
}

/** Tampilan tanda tangan tersimpan (daftar hadir). */
export function SignatureImage({ path, className, title }) {
  if (!path) return null
  return (
    <svg viewBox={`0 0 ${SIGNATURE_WIDTH} ${SIGNATURE_HEIGHT}`} className={className} role="img" aria-label={title ?? 'Tanda tangan'}>
      <path d={path} fill="none" stroke="#000" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
