import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { usersApi } from '@/api/usersApi'
import { applyServerErrors, errorMessage } from '@/api/axios'
import { createUserSchema, toUserPayload, updateUserSchema } from '@/schemas/userSchemas'
import { useDepartments, usePositions } from '@/hooks/useMasterData'
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Checkbox } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'
import { FieldError } from '@/components/ui/label'

const ROLES = [
  { value: 'admin', label: 'Admin', description: 'Membuat rapat, mengirim undangan, mengelola data' },
  { value: 'pimpinan', label: 'Pimpinan', description: 'Memimpin rapat & menyetujui notulensi' },
  { value: 'notulis', label: 'Notulis', description: 'Menyusun notulensi & keputusan' },
  { value: 'peserta', label: 'Peserta', description: 'Menerima undangan, konfirmasi & check-in' },
]

const empty = {
  name: '', email: '', nip: '', phone: '', department_id: '', position_id: '', password: '', is_active: true, roles: ['peserta'],
}

export function UserFormDialog({ open, onOpenChange, user }) {
  const editing = Boolean(user)
  const qc = useQueryClient()
  const { data: departments = [] } = useDepartments({ active_only: 1 })
  const { data: positions = [] } = usePositions({ active_only: 1 })

  const form = useForm({ resolver: zodResolver(editing ? updateUserSchema : createUserSchema), defaultValues: empty })
  const { register, handleSubmit, reset, setError, watch, setValue, formState: { errors } } = form

  useEffect(() => {
    if (!open) return
    reset(
      user
        ? {
            name: user.name, email: user.email, nip: user.nip ?? '', phone: user.phone ?? '',
            department_id: user.department ? String(user.department.id) : '',
            position_id: user.position ? String(user.position.id) : '',
            password: '', is_active: user.is_active, roles: user.roles.map((r) => r.name),
          }
        : empty,
    )
  }, [open, user, reset])

  const mutation = useMutation({
    mutationFn: (values) => (editing ? usersApi.update(user.id, toUserPayload(values)) : usersApi.create(toUserPayload(values))),
    onSuccess: (res) => {
      toast.success(res.message)
      qc.invalidateQueries({ queryKey: ['users'] })
      onOpenChange(false)
    },
    onError: (error) => {
      if (!applyServerErrors(error, setError)) toast.error(errorMessage(error))
    },
  })

  const roles = watch('roles')
  const toggleRole = (value) =>
    setValue('roles', roles.includes(value) ? roles.filter((r) => r !== value) : [...roles, value], { shouldValidate: true })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="lg"
        title={editing ? 'Ubah pengguna' : 'Tambah pengguna'}
        description="NIP dan No. HP dipakai sebagai kode verifikasi saat absen lewat tautan rapat. Jabatan Kepala Sekolah / Wakil Kepala Sekolah dapat login."
      >
        <form onSubmit={handleSubmit((v) => mutation.mutate(v))} noValidate className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nama lengkap" required error={errors.name?.message} className="sm:col-span-2">
              <Input autoComplete="off" {...register('name')} />
            </Field>
            <Field label="Email" required error={errors.email?.message}>
              <Input type="email" autoComplete="off" {...register('email')} />
            </Field>
            <Field label="No. HP" hint="Contoh: 0812 3456 7890" error={errors.phone?.message}>
              <Input inputMode="tel" {...register('phone')} />
            </Field>
            <Field label="NIP" error={errors.nip?.message}>
              <Input {...register('nip')} />
            </Field>
            <Field
              label={editing ? 'Kata sandi baru' : 'Kata sandi'}
              required={!editing}
              hint={editing ? 'Kosongkan bila tidak diubah.' : 'Minimal 8 karakter, berisi huruf dan angka.'}
              error={errors.password?.message}
            >
              <Input type="password" autoComplete="new-password" {...register('password')} />
            </Field>
            <Field label="Bidang" error={errors.department_id?.message}>
              <Select {...register('department_id')}>
                <option value="">Tidak ada</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Jabatan" error={errors.position_id?.message}>
              <Select {...register('position_id')}>
                <option value="">Tidak ada</option>
                {positions.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </Select>
            </Field>
          </div>

          <fieldset>
            <legend className="text-[13px] font-semibold">Role <span className="text-danger-600">*</span></legend>
            <div className="mt-2 grid gap-3 rounded-lg border border-line p-3 sm:grid-cols-2">
              {ROLES.map((r) => (
                <Checkbox
                  key={r.value}
                  label={r.label}
                  description={r.description}
                  checked={roles.includes(r.value)}
                  onChange={() => toggleRole(r.value)}
                />
              ))}
            </div>
            <FieldError message={errors.roles?.message} />
          </fieldset>

          <Checkbox label="Akun aktif" description="Akun nonaktif tidak dapat login." {...register('is_active')} />

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
            <Button type="submit" loading={mutation.isPending}>{editing ? 'Simpan perubahan' : 'Tambah pengguna'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
