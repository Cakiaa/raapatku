import { useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FileSpreadsheet, KeyRound, MessageCircleOff, MoreHorizontal, Pencil, Plus, UserCheck, UserX, Users } from 'lucide-react'
import { toast } from 'sonner'
import { usersApi } from '@/api/usersApi'
import { errorMessage } from '@/api/axios'
import { cleanParams, useQueryParams } from '@/hooks/useQueryParams'
import { useDepartments, usePositions } from '@/hooks/useMasterData'
import { useAuth } from '@/contexts/AuthContext'
import { PageHeader } from '@/components/ui/page-header'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { SearchInput } from '@/components/ui/search-input'
import { Select } from '@/components/ui/select'
import { Table, TD, TH, THead, TR } from '@/components/ui/table'
import { Pagination } from '@/components/ui/pagination'
import { Badge } from '@/components/ui/badge'
import { Avatar } from '@/components/ui/avatar'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState, ErrorState } from '@/components/ui/states'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { UserFormDialog } from '@/components/users/UserFormDialog'
import { ImportUsersDialog } from '@/components/users/ImportUsersDialog'
import { isPlaceholderEmail } from '@/lib/utils'

export default function UsersPage() {
  const { user: me } = useAuth()
  const qc = useQueryClient()
  const [filters, setFilters] = useQueryParams({ q: '', role: '', position_id: '', department_id: '', status: '', page: '1' })
  const [formOpen, setFormOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [toggling, setToggling] = useState(null)
  const [resetting, setResetting] = useState(null)
  const [tempPassword, setTempPassword] = useState(null)
  const { data: departments = [] } = useDepartments()
  const { data: positions = [] } = usePositions()

  const query = useQuery({
    queryKey: ['users', filters],
    queryFn: () => usersApi.list(cleanParams(filters)),
    placeholderData: keepPreviousData,
  })

  const toggleMutation = useMutation({
    mutationFn: ({ id, active }) => usersApi.setActive(id, active),
    onSuccess: (res) => {
      toast.success(res.message)
      qc.invalidateQueries({ queryKey: ['users'] })
      setToggling(null)
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  const resetMutation = useMutation({
    mutationFn: (id) => usersApi.resetPassword(id),
    onSuccess: (data) => {
      setTempPassword({ user: resetting, password: data.temporary_password })
      setResetting(null)
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  const rows = query.data?.data ?? []

  return (
    <div>
      <PageHeader
        title="Pengguna"
        description="Akun guru, pegawai, dan pimpinan yang dapat diundang ke rapat."
        actions={
          <>
            <Button variant="outline" onClick={() => setImportOpen(true)}>
              <FileSpreadsheet aria-hidden /> Impor peserta
            </Button>
            <Button onClick={() => { setEditing(null); setFormOpen(true) }}>
              <Plus aria-hidden /> Tambah pengguna
            </Button>
          </>
        }
      />

      <Card>
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_160px_190px_190px_150px]">
          <SearchInput value={filters.q} onChange={(q) => setFilters({ q })} placeholder="Cari nama, email, NIP, atau nomor" />
          <Select value={filters.role} onChange={(e) => setFilters({ role: e.target.value })} aria-label="Filter role">
            <option value="">Semua role</option>
            <option value="admin">Admin</option>
            <option value="pimpinan">Pimpinan</option>
            <option value="notulis">Notulis</option>
            <option value="peserta">Peserta</option>
          </Select>
          <Select value={filters.position_id} onChange={(e) => setFilters({ position_id: e.target.value })} aria-label="Filter kategori">
            <option value="">Semua kategori</option>
            {positions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <Select value={filters.department_id} onChange={(e) => setFilters({ department_id: e.target.value })} aria-label="Filter bidang">
            <option value="">Semua bidang</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
          <Select value={filters.status} onChange={(e) => setFilters({ status: e.target.value })} aria-label="Filter status">
            <option value="">Semua status</option>
            <option value="active">Aktif</option>
            <option value="inactive">Nonaktif</option>
          </Select>
        </div>

        {query.isPending ? (
          <div className="space-y-3 p-5">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10" />)}</div>
        ) : query.isError ? (
          <ErrorState message={errorMessage(query.error)} onRetry={query.refetch} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={Users}
            title={filters.q || filters.role || filters.status || filters.position_id ? 'Tidak ada pengguna yang cocok' : 'Belum ada pengguna'}
            message="Ubah filter, tambahkan pengguna baru, atau impor dari Excel."
          />
        ) : (
          <>
            <Table>
              <THead>
                <tr>
                  <TH>Nama</TH>
                  <TH className="hidden md:table-cell">Kategori & bidang</TH>
                  <TH>Role</TH>
                  <TH className="hidden lg:table-cell">No. HP</TH>
                  <TH>Status</TH>
                  <TH className="w-12"><span className="sr-only">Aksi</span></TH>
                </tr>
              </THead>
              <tbody>
                {rows.map((u) => (
                  <TR key={u.id}>
                    <TD>
                      <div className="flex items-center gap-3">
                        <Avatar name={u.name} className="size-8" />
                        <div className="min-w-0">
                          <p className="truncate font-semibold">{u.name}</p>
                          <p className="truncate text-xs text-muted">{isPlaceholderEmail(u.email) ? 'Tanpa email' : u.email}</p>
                        </div>
                      </div>
                    </TD>
                    <TD className="hidden text-muted md:table-cell">
                      {u.position ? <Badge tone="neutral">{u.position.name}</Badge> : <p>—</p>}
                      <p className="text-xs">{u.department?.name}</p>
                    </TD>
                    <TD>
                      <div className="flex flex-wrap gap-1">
                        {u.roles.map((r) => <Badge key={r.name} tone={r.name === 'admin' ? 'ink' : 'neutral'}>{r.display_name}</Badge>)}
                      </div>
                    </TD>
                    <TD className="tabular hidden text-muted lg:table-cell">
                      {u.phone ?? (
                        <span className="inline-flex items-center gap-1 text-warn-600">
                          <MessageCircleOff className="size-3.5" aria-hidden /> Belum diisi
                        </span>
                      )}
                    </TD>
                    <TD>{u.is_active ? <Badge tone="ok">Aktif</Badge> : <Badge tone="danger">Nonaktif</Badge>}</TD>
                    <TD>
                      <DropdownMenu>
                        <DropdownMenuTrigger className="grid size-8 place-items-center rounded-md text-muted hover:bg-paper" aria-label={`Aksi untuk ${u.name}`}>
                          <MoreHorizontal className="size-4" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent>
                          <DropdownMenuItem onSelect={() => { setEditing(u); setFormOpen(true) }}>
                            <Pencil aria-hidden /> Ubah data
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => setResetting(u)}>
                            <KeyRound aria-hidden /> Atur ulang kata sandi
                          </DropdownMenuItem>
                          <DropdownMenuItem disabled={u.id === me.id} onSelect={() => setToggling(u)}>
                            {u.is_active ? <UserX aria-hidden /> : <UserCheck aria-hidden />}
                            {u.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TD>
                  </TR>
                ))}
              </tbody>
            </Table>
            <Pagination meta={query.data.meta} onPageChange={(page) => setFilters({ page }, { resetPage: false })} />
          </>
        )}
      </Card>

      <UserFormDialog open={formOpen} onOpenChange={setFormOpen} user={editing} />
      <ImportUsersDialog open={importOpen} onOpenChange={setImportOpen} />

      <ConfirmDialog
        open={!!toggling}
        onOpenChange={(v) => !v && setToggling(null)}
        title={toggling?.is_active ? `Nonaktifkan ${toggling?.name}?` : `Aktifkan ${toggling?.name}?`}
        description={toggling?.is_active ? 'Pengguna tidak dapat login dan sesi yang sedang berjalan diakhiri. Riwayat rapatnya tetap tersimpan.' : 'Pengguna dapat login kembali.'}
        confirmLabel={toggling?.is_active ? 'Nonaktifkan' : 'Aktifkan'}
        tone={toggling?.is_active ? 'danger' : 'primary'}
        loading={toggleMutation.isPending}
        onConfirm={() => toggleMutation.mutate({ id: toggling.id, active: !toggling.is_active })}
      />

      <ConfirmDialog
        open={!!resetting}
        onOpenChange={(v) => !v && setResetting(null)}
        title={`Atur ulang kata sandi ${resetting?.name}?`}
        description="Kata sandi lama langsung tidak berlaku dan sesi pengguna diakhiri."
        confirmLabel="Buat kata sandi sementara"
        loading={resetMutation.isPending}
        onConfirm={() => resetMutation.mutate(resetting.id)}
      />

      <Dialog open={!!tempPassword} onOpenChange={(v) => !v && setTempPassword(null)}>
        <DialogContent size="sm" title="Kata sandi sementara" description={`Untuk ${tempPassword?.user?.name}. Hanya ditampilkan sekali.`}>
          <p className="tabular rounded-lg border border-line bg-paper px-4 py-3 text-center text-lg font-bold tracking-wider select-all">
            {tempPassword?.password}
          </p>
          <p className="mt-3 text-[13px] text-muted">Sampaikan secara langsung, lalu minta pengguna menggantinya.</p>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(tempPassword.password)
                  toast.success('Kata sandi disalin.')
                } catch {
                  toast.error('Tidak dapat menyalin. Salin secara manual.')
                }
              }}
            >
              Salin
            </Button>
            <Button onClick={() => setTempPassword(null)}>Selesai</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
