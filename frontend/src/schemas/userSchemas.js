import { z } from 'zod'

const phone = z
  .string()
  .trim()
  .regex(/^(\+?[0-9\s-]{9,20})?$/, 'No. HP hanya boleh berisi angka, spasi, + atau -.')

const password = z
  .string()
  .min(8, 'Kata sandi minimal 8 karakter.')
  .regex(/[A-Za-z]/, 'Kata sandi harus memuat huruf.')
  .regex(/[0-9]/, 'Kata sandi harus memuat angka.')

const base = {
  name: z.string().trim().min(1, 'Nama wajib diisi.').max(150),
  email: z.string().trim().min(1, 'Email wajib diisi.').email('Format email tidak valid.'),
  nip: z.string().trim().max(30).optional().or(z.literal('')),
  phone: phone.optional().or(z.literal('')),
  department_id: z.string().optional(),
  position_id: z.string().optional(),
  is_active: z.boolean(),
  roles: z.array(z.string()).min(1, 'Pilih minimal satu role.'),
}

export const createUserSchema = z.object({ ...base, password })
export const updateUserSchema = z.object({ ...base, password: password.optional().or(z.literal('')) })

export function toUserPayload(values) {
  return {
    ...values,
    nip: values.nip || null,
    phone: values.phone || null,
    department_id: values.department_id ? Number(values.department_id) : null,
    position_id: values.position_id ? Number(values.position_id) : null,
    password: values.password || undefined,
  }
}

export const departmentSchema = z.object({
  code: z.string().trim().min(1, 'Kode wajib diisi.').max(30).regex(/^[A-Za-z0-9_-]+$/, 'Kode hanya huruf, angka, - atau _.'),
  name: z.string().trim().min(1, 'Nama wajib diisi.').max(150),
  description: z.string().max(1000).optional().or(z.literal('')),
  is_active: z.boolean(),
})

export const positionSchema = z.object({
  code: z.string().trim().min(1, 'Kode wajib diisi.').max(30).regex(/^[A-Za-z0-9_-]+$/, 'Kode hanya huruf, angka, - atau _.'),
  name: z.string().trim().min(1, 'Nama wajib diisi.').max(150),
  level: z.coerce.number({ error: 'Level harus angka.' }).int().min(1, 'Minimal 1.').max(999),
  is_active: z.boolean(),
})
