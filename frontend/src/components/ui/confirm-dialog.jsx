import { useState } from 'react'
import { Dialog, DialogContent, DialogFooter } from './dialog'
import { Button } from './button'
import { Textarea } from './textarea'
import { FieldError, Label } from './label'

/**
 * Modal konfirmasi untuk aksi penting. Bila `reasonLabel` diisi, alasan wajib diisi
 * (mis. membatalkan rapat, koreksi absensi).
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Lanjutkan',
  tone = 'primary',
  loading = false,
  reasonLabel,
  reasonPlaceholder,
  onConfirm,
  children,
}) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState(null)

  const submit = async () => {
    if (reasonLabel && reason.trim().length < 5) {
      setError('Tuliskan alasan minimal 5 karakter.')
      return
    }
    setError(null)
    await onConfirm?.(reason.trim())
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) {
          setReason('')
          setError(null)
        }
        onOpenChange(v)
      }}
    >
      <DialogContent title={title} description={description} size="sm">
        {children}
        {reasonLabel && (
          <div className="space-y-1.5">
            <Label htmlFor="confirm-reason">{reasonLabel}</Label>
            <Textarea
              id="confirm-reason"
              rows={3}
              value={reason}
              placeholder={reasonPlaceholder}
              onChange={(e) => setReason(e.target.value)}
              invalid={!!error}
            />
            <FieldError message={error} />
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>
            Batal
          </Button>
          <Button variant={tone} onClick={submit} loading={loading}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
