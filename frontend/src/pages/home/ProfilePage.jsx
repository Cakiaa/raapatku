import { useAuth } from '@/contexts/AuthContext'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Avatar } from '@/components/ui/avatar'
import { formatDate, formatTime } from '@/lib/format'

export default function ProfilePage() {
  const { user } = useAuth()

  const rows = [
    ['Email', user.email],
    ['NIP', user.nip || 'Belum diisi'],
    ['Nomor HP', user.phone || 'Belum diisi'],
    ['Bidang', user.department?.name || 'Belum diisi'],
    ['Jabatan', user.position?.name || 'Belum diisi'],
    ['Login terakhir', user.last_login_at ? `${formatDate(user.last_login_at)}, ${formatTime(user.last_login_at)}` : 'Belum pernah'],
  ]

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold tracking-tight">Profil saya</h1>
      <Card>
        <CardHeader>
          <div className="flex items-center gap-4">
            <Avatar name={user.name} className="size-14 text-base" />
            <div>
              <p className="text-lg font-bold">{user.name}</p>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {user.roles?.map((r) => (
                  <Badge key={r.name} tone="info">
                    {r.display_name}
                  </Badge>
                ))}
              </div>
            </div>
          </div>
        </CardHeader>
        <CardBody>
          <dl className="divide-y divide-line">
            {rows.map(([label, value]) => (
              <div key={label} className="grid gap-1 py-3 sm:grid-cols-[180px_1fr]">
                <dt className="text-[13px] text-muted">{label}</dt>
                <dd className="text-sm">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-[13px] text-muted">Perubahan data profil dilakukan oleh Admin sekolah.</p>
        </CardBody>
      </Card>
    </div>
  )
}
