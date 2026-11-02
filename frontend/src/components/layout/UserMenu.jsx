import { useNavigate } from 'react-router-dom'
import { ChevronDown, LogOut, UserRound } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/contexts/AuthContext'
import { Avatar } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

export function UserMenu() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const roleNames = user?.roles?.map((r) => r.display_name).join(', ')

  const handleLogout = async () => {
    try {
      await logout()
      toast.success('Anda telah keluar.')
    } catch {
      // Sesi lokal tetap dibersihkan oleh AuthContext walau request gagal.
    }
    navigate('/login', { replace: true })
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex items-center gap-2.5 rounded-lg py-1 pr-1.5 pl-1 hover:bg-paper data-[state=open]:bg-paper">
        <Avatar name={user?.name} />
        <span className="hidden text-left md:block">
          <span className="block max-w-40 truncate text-sm font-semibold text-text">{user?.name}</span>
          <span className="block max-w-40 truncate text-xs text-muted">{roleNames}</span>
        </span>
        <ChevronDown className="hidden size-4 text-subtle md:block" aria-hidden />
        <span className="sr-only">Menu profil</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel>
          <p className="truncate text-sm font-semibold text-text">{user?.name}</p>
          <p className="truncate text-xs text-muted">{user?.email}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate('/profil')}>
          <UserRound aria-hidden /> Profil saya
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={handleLogout} className="text-danger-600 [&_svg]:text-danger-600">
          <LogOut aria-hidden /> Keluar
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
