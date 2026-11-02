import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Download, FileSpreadsheet } from 'lucide-react'
import { toast } from 'sonner'
import { usersApi } from '@/api/usersApi'
import { errorMessage } from '@/api/axios'
import { useDownload } from '@/hooks/useDownload'
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'

/**
 * Impor peserta dari Excel/CSV. Kolom: Nama, Email, No HP, NIP, Kategori, Bidang.
 * Kategori = Karyawan / Staf / Guru / Wakil Kepala Sekolah. Semua akun memakai satu kata sandi awal.
 * Server memvalidasi semua baris dulu; bila ada yang salah, tidak ada yang disimpan.
 */
export function ImportUsersDialog({ open, onOpenChange }) {
  const qc = useQueryClient()
  const { busy, download } = useDownload()
  const [file, setFile] = useState(null)
  const [password, setPassword] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [problem, setProblem] = useState(null)

  useEffect(() => {
    if (!open) return
    setFile(null)
    setPassword('')
    setFieldErrors({})
    setProblem(null)
  }, [open])

  const mutation = useMutation({
    mutationFn: () => usersApi.importFile(file, password),
    onSuccess: (res) => {
      toast.success(res.message)
      qc.invalidateQueries({ queryKey: ['users'] })
      qc.invalidateQueries({ queryKey: ['user-options'] })
      onOpenChange(false)
    },
    onError: (e) => {
      const body = e?.response?.data
      if (body?.code === 'import_invalid') {
        setFieldErrors({})
        setProblem({ message: body.message, rows: body.rows ?? [] })
        return
      }
      if (body?.errors) {
        setProblem(null)
        setFieldErrors({ file: body.errors.file?.[0] ?? body.errors.format?.[0], password: body.errors.password?.[0] })
        return
      }
      toast.error(errorMessage(e))
    },
  })

  const submit = (e) => {
    e.preventDefault()
    const errors = {}
    if (!file) errors.file = 'Pilih berkas Excel atau CSV.'
    if (!password) errors.password = 'Isi kata sandi awal untuk semua akun.'
    setFieldErrors(errors)
    if (Object.keys(errors).length) return
    setProblem(null)
    mutation.mutate()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg" title="Impor peserta" description="Tambahkan banyak guru, staf, karyawan, dan wakil kepala sekolah sekaligus dari berkas Excel atau CSV.">
        <form onSubmit={submit} className="space-y-4">
          <div className="rounded-lg border border-line bg-paper p-3 text-[13px]">
            <p className="font-semibold">Format berkas</p>
            <p className="mt-1 text-muted">
              Kolom: <b>Nama</b>, Email, No HP, NIP, <b>Kategori</b>, Bidang (tebal = wajib). Kategori diisi
              <b> Karyawan</b>, <b>Staf</b>, <b>Guru</b>, atau <b>Wakil Kepala Sekolah</b>. Email boleh kosong: peserta tetap
              dapat absen lewat tautan rapat (kode: NIP atau 4 digit terakhir No HP).
            </p>
            <Button
              type="button"
              variant="link"
              size="sm"
              className="mt-1 px-0"
              loading={busy === 'template'}
              onClick={() => download('template', '/users/import-template', {}, 'template-impor-peserta.xlsx')}
            >
              {busy !== 'template' && <Download aria-hidden />} Unduh template Excel
            </Button>
          </div>

          <Field label="Berkas Excel / CSV" required error={fieldErrors.file}>
            <Input
              type="file"
              accept=".xlsx,.csv"
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null)
                setProblem(null)
              }}
            />
          </Field>

          <Field label="Kata sandi awal untuk semua akun" required error={fieldErrors.password} hint="Minimal 8 karakter, huruf dan angka. Peserta yang punya email login dengan email masing-masing + kata sandi ini.">
            <Input type="text" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="mis. Smam1ta2026" />
          </Field>

          {problem && (
            <div className="rounded-lg border border-danger-600/40 bg-danger-50 p-3" role="alert">
              <p className="text-sm font-semibold text-danger-600">{problem.message}</p>
              {problem.rows.length > 0 && (
                <ul className="mt-2 max-h-56 space-y-1.5 overflow-y-auto text-[13px]">
                  {problem.rows.map((r) => (
                    <li key={r.row}>
                      <span className="font-semibold">Baris {r.row}{r.name ? ` (${r.name})` : ''}:</span> {r.errors.join(' ')}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
            <Button type="submit" loading={mutation.isPending}>
              {!mutation.isPending && <FileSpreadsheet aria-hidden />} Impor
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
