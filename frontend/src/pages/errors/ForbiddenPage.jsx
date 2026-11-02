import { Link } from 'react-router-dom'
import { ShieldX } from 'lucide-react'
import { Button } from '@/components/ui/button'

export default function ForbiddenPage() {
  return (
    <div className="flex flex-col items-center px-6 py-20 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-danger-50 text-danger-600">
        <ShieldX className="size-6" aria-hidden />
      </span>
      <h1 className="mt-4 text-xl font-bold">Halaman ini bukan untuk peran Anda</h1>
      <p className="mt-2 max-w-sm text-sm text-muted">
        Hubungi Admin sekolah bila Anda memerlukan akses ke halaman ini.
      </p>
      <Button asChild variant="outline" className="mt-6">
        <Link to="/">Kembali ke halaman awal</Link>
      </Button>
    </div>
  )
}
