import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { Eye, EyeOff, LogIn } from 'lucide-react'
import { toast } from 'sonner'
import { loginSchema } from '@/schemas/authSchemas'
import { useAuth } from '@/contexts/AuthContext'
import { applyServerErrors, errorMessage } from '@/api/axios'
import { appInfoApi } from '@/api/appInfoApi'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { FieldError, Label } from '@/components/ui/label'
import { PortalCard, PortalShell } from '@/components/layout/PortalShell'

export default function LoginPage() {
  const { login, isLoggingIn } = useAuth()
  const [showPassword, setShowPassword] = useState(false)
  const [formError, setFormError] = useState(null)
  const { data: info } = useQuery({ queryKey: ['app-info'], queryFn: appInfoApi.get, staleTime: Infinity, retry: false })

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '', remember: false } })

  const onSubmit = async (values) => {
    setFormError(null)
    try {
      const user = await login(values)
      // Navigasi ke tujuan ditangani <GuestOnly> segera setelah sesi tersimpan.
      toast.success(`Selamat datang, ${user.name.replace(/\.$/, '')}.`)
    } catch (error) {
      const status = error?.response?.status
      if (status === 422 && applyServerErrors(error, setError)) return
      setFormError(errorMessage(error, 'Login gagal. Coba lagi.'))
    }
  }

  return (
    <PortalShell letter={info ? { institution_name: info.institution_name } : undefined}>
      <div className="mx-auto w-full max-w-[460px]">
        <PortalCard className="p-0 sm:p-0">
          <div className="px-7 pt-7 sm:px-9">
            <h1 className="text-center text-xl font-bold tracking-tight">Formulir Masuk <span className="text-danger-600">Admin</span></h1>
            <hr className="mt-4 border-line" />
          </div>

          <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5 px-7 pt-6 pb-8 sm:px-9">
            <div>
              <p className="text-sm text-muted">Khusus Admin, Kepala Sekolah, dan Wakil Kepala Sekolah. Anggota lain cukup membuka tautan undangan rapat dari Admin.</p>
            </div>

            {formError && (
              <div role="alert" className="rounded-lg border border-danger-600/20 bg-danger-50 px-3.5 py-2.5 text-sm text-danger-600">
                {formError}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="username"
                inputMode="email"
                placeholder="nama@sekolah.sch.id"
                invalid={!!errors.email}
                aria-describedby={errors.email ? 'email-error' : undefined}
                {...register('email')}
              />
              <FieldError id="email-error" message={errors.email?.message} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password">Kata sandi</Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  className="pr-10"
                  invalid={!!errors.password}
                  aria-describedby={errors.password ? 'password-error' : undefined}
                  {...register('password')}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute top-1/2 right-1.5 grid size-7 -translate-y-1/2 place-items-center rounded-md text-subtle hover:text-text"
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
              <FieldError id="password-error" message={errors.password?.message} />
            </div>

            <label className="flex items-center gap-2.5 text-sm text-muted select-none">
              <input type="checkbox" className="size-4 rounded border-line accent-cobalt-600" {...register('remember')} />
              Tetap masuk di perangkat ini
            </label>

            <Button type="submit" size="lg" className="w-full" loading={isLoggingIn}>
              {!isLoggingIn && <LogIn aria-hidden />}
              Masuk
            </Button>
          </form>
        </PortalCard>
        <p className="mt-5 text-center text-xs text-white/85">
          Lupa kata sandi? Hubungi Admin sekolah untuk mengatur ulang.
        </p>
      </div>
    </PortalShell>
  )
}
