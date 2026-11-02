import { useEffect, useMemo, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Search, UserMinus, UserPlus, Users } from 'lucide-react'
import { toast } from 'sonner'
import { usersApi } from '@/api/usersApi'
import { errorMessage } from '@/api/axios'
import { Input } from '@/components/ui/input'
import { useUserOptions } from '@/hooks/useUserOptions'
import { usePositions } from '@/hooks/useMasterData'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { cn, isPlaceholderEmail } from '@/lib/utils'

/**
 * Pemilih peserta wajib & opsional. `known` = peta id → info pengguna untuk peserta
 * yang sudah tersimpan (saat mengedit), agar nama tampil tanpa pencarian ulang.
 */
export function ParticipantPicker({ required, optional, onChange, known = {}, autoIds = [], error }) {
  const [q, setQ] = useState('')
  const [debounced, setDebounced] = useState('')
  const [positionId, setPositionId] = useState('')
  const [cache, setCache] = useState(known)
  const { data: positions = [] } = usePositions({ active_only: 1 })
  const { data: results = [], isFetching } = useUserOptions(debounced, true, positionId)
  const category = positions.find((p) => String(p.id) === String(positionId))?.name

  useEffect(() => setCache((c) => ({ ...known, ...c })), [known])
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 250)
    return () => clearTimeout(t)
  }, [q])

  const selected = useMemo(() => new Set([...required, ...optional]), [required, optional])

  const add = (user, isRequired) => {
    setCache((c) => ({ ...c, [user.id]: user }))
    const r = required.filter((id) => id !== user.id)
    const o = optional.filter((id) => id !== user.id)
    onChange(isRequired ? [...r, user.id] : r, isRequired ? o : [...o, user.id])
  }
  const remove = (id) => onChange(required.filter((x) => x !== id), optional.filter((x) => x !== id))
  const toggle = (id) =>
    required.includes(id)
      ? onChange(required.filter((x) => x !== id), [...optional, id])
      : onChange([...required, id], optional.filter((x) => x !== id))

  /** Tambahkan semua hasil (mis. seluruh Guru) sebagai peserta wajib atau opsional. */
  const addAllResults = (isRequired = true) => {
    const fresh = results.filter((u) => !selected.has(u.id) && !autoIds.includes(u.id))
    setCache((c) => ({ ...c, ...Object.fromEntries(fresh.map((u) => [u.id, u])) }))
    const ids = fresh.map((u) => u.id)
    onChange(isRequired ? [...required, ...ids] : required, isRequired ? optional : [...optional, ...ids])
  }

  const [guestOpen, setGuestOpen] = useState(false)
  const [guest, setGuest] = useState({ name: '', organization: '', phone: '' })
  const addGuest = useMutation({
    mutationFn: () => usersApi.addGuest({ name: guest.name.trim(), organization: guest.organization.trim() || null, phone: guest.phone.trim() || null }),
    onSuccess: (r) => {
      toast.success(r.message)
      add(r.data, true)
      setGuest({ name: '', organization: '', phone: '' })
      setGuestOpen(false)
    },
    onError: (e) => toast.error(e?.response?.data?.errors ? Object.values(e.response.data.errors).flat()[0] : errorMessage(e)),
  })
  // Enter di isian tamu jangan mengirim formulir rapat.
  const guestKey = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (guest.name.trim()) addGuest.mutate()
    }
  }

  const list = [...required.map((id) => ({ id, req: true })), ...optional.map((id) => ({ id, req: false }))]

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="rounded-lg border border-line">
        <div className="flex gap-2 border-b border-line p-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle" aria-hidden />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Cari nama, NIP, atau email"
              aria-label="Cari peserta"
              className="h-9 w-full rounded-md bg-paper pr-3 pl-9 text-sm focus:bg-surface focus:outline-none focus:ring-2 focus:ring-cobalt-100"
            />
          </div>
          <select
            value={positionId}
            onChange={(e) => setPositionId(e.target.value)}
            aria-label="Filter kategori peserta"
            className="h-9 max-w-44 rounded-md border border-line bg-surface px-2 text-sm focus:outline-none focus:ring-2 focus:ring-cobalt-100"
          >
            <option value="">Semua kategori</option>
            {positions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <ul className="max-h-72 divide-y divide-line overflow-y-auto">
          {results.length === 0 && (
            <li className="px-4 py-6 text-center text-sm text-muted">{isFetching ? 'Mencari…' : 'Tidak ada pengguna aktif yang cocok.'}</li>
          )}
          {results.map((u) => {
            const isAuto = autoIds.includes(u.id)
            const chosen = selected.has(u.id)
            return (
              <li key={u.id} className="flex items-center gap-2 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{u.name}</p>
                  <p className="truncate text-xs text-muted">{[u.position, u.department].filter(Boolean).join(', ') || (isPlaceholderEmail(u.email) ? 'Tanpa email' : u.email)}</p>
                </div>
                {isAuto ? (
                  <span className="text-xs text-subtle">Otomatis</span>
                ) : chosen ? (
                  <span className="text-xs font-semibold text-ok-600">Dipilih</span>
                ) : (
                  <div className="flex gap-1">
                    <Button type="button" size="sm" variant="outline" onClick={() => add(u, true)}>Wajib</Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => add(u, false)}>Opsional</Button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
        {results.some((u) => !selected.has(u.id) && !autoIds.includes(u.id)) && (
          <div className="flex flex-wrap justify-end gap-x-3 border-t border-line p-2">
            <Button type="button" size="sm" variant="link" onClick={() => addAllResults(true)}>
              {category ? `Pilih semua ${category} sebagai wajib` : 'Pilih semua sebagai wajib'}
            </Button>
            <Button type="button" size="sm" variant="link" onClick={() => addAllResults(false)}>
              {category ? `Pilih semua ${category} sebagai opsional` : 'Pilih semua sebagai opsional'}
            </Button>
          </div>
        )}
        <div className="border-t border-line p-2">
          {guestOpen ? (
            <div className="space-y-2 rounded-md bg-paper p-3">
              <p className="text-[13px] font-semibold">Tamu dari luar sekolah</p>
              <Input value={guest.name} onChange={(e) => setGuest((g) => ({ ...g, name: e.target.value }))} onKeyDown={guestKey} placeholder="Nama tamu (wajib)" aria-label="Nama tamu" maxLength={100} />
              <div className="grid gap-2 sm:grid-cols-2">
                <Input value={guest.organization} onChange={(e) => setGuest((g) => ({ ...g, organization: e.target.value }))} onKeyDown={guestKey} placeholder="Instansi, mis. Komite Sekolah" aria-label="Instansi tamu" maxLength={45} />
                <Input value={guest.phone} onChange={(e) => setGuest((g) => ({ ...g, phone: e.target.value }))} onKeyDown={guestKey} placeholder="No. HP (untuk kode absen)" aria-label="No. HP tamu" inputMode="tel" />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" size="sm" variant="ghost" onClick={() => setGuestOpen(false)}>Batal</Button>
                <Button type="button" size="sm" disabled={!guest.name.trim()} loading={addGuest.isPending} onClick={() => addGuest.mutate()}>Tambahkan sebagai peserta</Button>
              </div>
            </div>
          ) : (
            <Button type="button" size="sm" variant="ghost" onClick={() => setGuestOpen(true)}><UserPlus aria-hidden /> Tambah tamu (komite, dinas, wali murid)</Button>
          )}
        </div>
      </div>

      <div className={cn('rounded-lg border', error ? 'border-danger-600' : 'border-line')}>
        <div className="flex items-center justify-between border-b border-line px-3 py-2.5 text-sm">
          <span className="font-semibold">Peserta terpilih</span>
          <span className="tabular text-xs text-muted">
            {required.length} wajib, {optional.length} opsional
          </span>
        </div>
        {list.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
            <Users className="size-5 text-subtle" aria-hidden />
            <p className="text-sm text-muted">Belum ada peserta. Pimpinan, moderator, dan notulis ditambahkan otomatis.</p>
          </div>
        ) : (
          <ul className="max-h-80 divide-y divide-line overflow-y-auto">
            {list.map(({ id, req }) => {
              const u = cache[id]
              return (
                <li key={id} className="flex items-center gap-2 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 truncate text-sm font-medium">
                      {u?.name ?? `Pengguna #${id}`}
                    </p>
                    <p className="truncate text-xs text-muted">{u?.position}</p>
                  </div>
                  <button type="button" onClick={() => toggle(id)} title="Ubah wajib/opsional">
                    <Badge tone={req ? 'info' : 'neutral'}>{req ? 'Wajib' : 'Opsional'}</Badge>
                  </button>
                  <Button type="button" variant="ghost" size="icon" onClick={() => remove(id)} aria-label={`Hapus ${u?.name ?? id}`}>
                    <UserMinus />
                  </Button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
      {error && <p role="alert" className="text-[13px] text-danger-600 lg:col-span-2">{error}</p>}
    </div>
  )
}
