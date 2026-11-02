import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { applyServerErrors, errorMessage } from '@/api/axios'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Table, TD, TH, THead, TR } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState, ErrorState } from '@/components/ui/states'
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'

/**
 * Tabel CRUD generik untuk bidang & jabatan.
 * `kind` = 'department' | 'position' menentukan field tambahan (deskripsi / level).
 */
export function MasterDataTab({ kind, api, queryKey, schema, label }) {
  const qc = useQueryClient()
  const [editing, setEditing] = useState(undefined) // undefined = tertutup, null = baru
  const [deleting, setDeleting] = useState(null)
  const query = useQuery({ queryKey: [queryKey, {}], queryFn: () => api.list() })

  const defaults = kind === 'position' ? { code: '', name: '', level: 10, is_active: true } : { code: '', name: '', description: '', is_active: true }
  const form = useForm({ resolver: zodResolver(schema), defaultValues: defaults })
  const { register, handleSubmit, reset, setError, formState: { errors } } = form

  useEffect(() => {
    if (editing !== undefined) reset(editing ? { ...defaults, ...editing, description: editing.description ?? '' } : defaults)
  }, [editing]) // eslint-disable-line react-hooks/exhaustive-deps

  const invalidate = () => qc.invalidateQueries({ queryKey: [queryKey] })

  const save = useMutation({
    mutationFn: (values) => (editing ? api.update(editing.id, values) : api.create(values)),
    onSuccess: (res) => {
      toast.success(res.message)
      invalidate()
      setEditing(undefined)
    },
    onError: (e) => !applyServerErrors(e, setError) && toast.error(errorMessage(e)),
  })

  const remove = useMutation({
    mutationFn: (id) => api.remove(id),
    onSuccess: (res) => {
      toast.success(res.message)
      invalidate()
      setDeleting(null)
    },
    onError: (e) => {
      toast.error(errorMessage(e))
      setDeleting(null)
    },
  })

  const rows = query.data ?? []

  return (
    <Card>
      <div className="flex items-center justify-between gap-3 px-5 py-4">
        <p className="text-sm text-muted">{rows.length} {label.toLowerCase()} terdaftar</p>
        <Button size="sm" onClick={() => setEditing(null)}>
          <Plus aria-hidden /> Tambah {label.toLowerCase()}
        </Button>
      </div>

      {query.isPending ? (
        <div className="space-y-2 p-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-9" />)}</div>
      ) : query.isError ? (
        <ErrorState message={errorMessage(query.error)} onRetry={query.refetch} />
      ) : rows.length === 0 ? (
        <EmptyState title={`Belum ada ${label.toLowerCase()}`} message={`Tambahkan ${label.toLowerCase()} untuk mengelompokkan pengguna.`} />
      ) : (
        <Table>
          <THead>
            <tr>
              <TH>Kode</TH>
              <TH>Nama</TH>
              {kind === 'position' && <TH className="text-right">Level</TH>}
              <TH className="text-right">Pengguna</TH>
              <TH>Status</TH>
              <TH className="w-24"><span className="sr-only">Aksi</span></TH>
            </tr>
          </THead>
          <tbody>
            {rows.map((row) => (
              <TR key={row.id}>
                <TD className="font-semibold">{row.code}</TD>
                <TD>
                  {row.name}
                  {row.description && <p className="text-xs text-muted">{row.description}</p>}
                </TD>
                {kind === 'position' && <TD className="tabular text-right">{row.level}</TD>}
                <TD className="tabular text-right">{row.users_count}</TD>
                <TD>{row.is_active ? <Badge tone="ok">Aktif</Badge> : <Badge>Nonaktif</Badge>}</TD>
                <TD>
                  <div className="flex justify-end gap-1">
                    <Button variant="ghost" size="icon" onClick={() => setEditing(row)} aria-label={`Ubah ${row.name}`}>
                      <Pencil />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => setDeleting(row)} aria-label={`Hapus ${row.name}`}>
                      <Trash2 />
                    </Button>
                  </div>
                </TD>
              </TR>
            ))}
          </tbody>
        </Table>
      )}

      <Dialog open={editing !== undefined} onOpenChange={(v) => !v && setEditing(undefined)}>
        <DialogContent size="sm" title={editing ? `Ubah ${label.toLowerCase()}` : `Tambah ${label.toLowerCase()}`}>
          <form onSubmit={handleSubmit((v) => save.mutate(v))} noValidate className="space-y-4">
            <Field label="Kode" required error={errors.code?.message} hint="Singkat, mis. KUR atau WAKA">
              <Input className="uppercase" {...register('code')} />
            </Field>
            <Field label="Nama" required error={errors.name?.message}>
              <Input {...register('name')} />
            </Field>
            {kind === 'position' ? (
              <Field label="Level" required error={errors.level?.message} hint="1 = jabatan tertinggi. Dipakai untuk urutan.">
                <Input type="number" min={1} max={999} {...register('level')} />
              </Field>
            ) : (
              <Field label="Deskripsi" error={errors.description?.message}>
                <Textarea rows={2} {...register('description')} />
              </Field>
            )}
            <Checkbox label="Aktif" description="Nonaktif tidak muncul di pilihan formulir." {...register('is_active')} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditing(undefined)}>Batal</Button>
              <Button type="submit" loading={save.isPending}>Simpan</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(v) => !v && setDeleting(null)}
        title={`Hapus ${deleting?.name}?`}
        description={deleting?.users_count ? `Masih dipakai ${deleting.users_count} pengguna — penghapusan akan ditolak. Nonaktifkan saja.` : 'Data dapat dipulihkan oleh administrator basis data.'}
        confirmLabel="Hapus"
        tone="danger"
        loading={remove.isPending}
        onConfirm={() => remove.mutate(deleting.id)}
      />
    </Card>
  )
}
