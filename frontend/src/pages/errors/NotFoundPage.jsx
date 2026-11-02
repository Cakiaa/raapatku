import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'

export default function NotFoundPage() {
  return (
    <div className="grid min-h-[60dvh] place-items-center px-6 text-center">
      <div>
        <p className="tabular text-5xl font-bold text-ink-200">404</p>
        <h1 className="mt-3 text-xl font-bold">Halaman tidak ditemukan</h1>
        <p className="mt-2 text-sm text-muted">Periksa kembali alamat yang Anda buka.</p>
        <Button asChild variant="outline" className="mt-6">
          <Link to="/">Kembali ke halaman awal</Link>
        </Button>
      </div>
    </div>
  )
}
