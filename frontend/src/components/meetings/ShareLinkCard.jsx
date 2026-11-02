import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { QRCodeSVG } from 'qrcode.react'
import { Link } from 'react-router-dom'
import { AlertTriangle, BellRing, ClipboardList, Copy, ExternalLink, Link2, Maximize2, MessageCircle, Printer, QrCode } from 'lucide-react'
import { Card, CardBody } from '@/components/ui/card'
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { appInfoApi } from '@/api/appInfoApi'
import { copyText } from '@/lib/clipboard'
import { formatDate, formatTimeRange } from '@/lib/format'

/** Pesan undangan resmi untuk WhatsApp (*tebal*, _miring_) + tautan undangan & absen. */
function shareMessage(meeting, institution, url) {
  const tz = meeting.timezone
  const place = [meeting.room, meeting.location].filter(Boolean).join(', ')
  const where = meeting.type === 'online'
    ? `Daring (${meeting.online_platform || 'online'})`
    : meeting.type === 'hybrid' ? `${place} / daring (${meeting.online_platform || 'online'})` : place
  const agenda = meeting.agenda.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const lines = [
    '*UNDANGAN RAPAT*',
    institution && `_${institution}_`,
    '',
    'Kepada Yth.',
    'Bapak/Ibu Peserta Rapat',
    '',
    'Dengan hormat, kami mengundang Bapak/Ibu untuk menghadiri:',
    '',
    `*${meeting.title}*`,
    `🗓 Hari, tanggal : ${formatDate(meeting.start_at, { timeZone: tz })}`,
    `⏰ Waktu : ${formatTimeRange(meeting.start_at, meeting.end_at, tz)}`,
    where && `📍 Tempat : ${where}`,
    agenda.length > 1 ? '📋 Acara :' : `📋 Acara : ${agenda[0] ?? '-'}`,
    ...(agenda.length > 1 ? agenda.map((a, i) => `   ${/^\d+[.)]/.test(a) ? a : `${i + 1}. ${a}`}`) : []),
    '',
    '*Undangan, konfirmasi & absen kehadiran:*',
    url,
    '_Buka tautan → pilih nama Anda → konfirmasi kehadiran; saat rapat tekan "Absen sekarang"._',
    '_Kode verifikasi: NIP/nomor induk atau 4 digit terakhir No. HP Anda._',
    '',
    'Mengingat pentingnya acara tersebut, kehadiran Bapak/Ibu tepat waktu sangat kami harapkan. Terima kasih.',
    '',
    'Hormat kami,',
    meeting.leader?.name ?? institution,
  ]
  return lines.filter((line) => line !== false && line !== null && line !== undefined).join('\n')
}

/** Pengingat singkat menjelang rapat (WhatsApp otomatis dinonaktifkan; Admin mengirim manual). */
function reminderMessage(meeting, url) {
  const tz = meeting.timezone
  const place = meeting.type === 'online' ? `daring (${meeting.online_platform || 'online'})` : [meeting.room, meeting.location].filter(Boolean).join(', ')
  return [
    '*PENGINGAT RAPAT*',
    '',
    `Mengingatkan kembali *${meeting.title}*`,
    `🗓 ${formatDate(meeting.start_at, { timeZone: tz })}`,
    `⏰ ${formatTimeRange(meeting.start_at, meeting.end_at, tz)}`,
    place && `📍 ${place}`,
    '',
    'Mohon hadir tepat waktu dan lakukan absen melalui tautan berikut:',
    url,
    '',
    'Terima kasih.',
  ].filter((line) => line !== false && line !== null && line !== undefined).join('\n')
}

/** Satu tautan/QR untuk semua peserta. Hanya tampil bagi Admin (server mengirim share_url). */
export function ShareLinkCard({ meeting }) {
  const [showQr, setShowQr] = useState(false)
  const qrRef = useRef(null)
  const { data: info } = useQuery({ queryKey: ['app-info'], queryFn: appInfoApi.get, staleTime: Infinity, retry: false })
  if (meeting.status === 'cancelled') return null
  if (!meeting.share_url) {
    if (meeting.status !== 'draft' || !meeting.can.update) return null
    return (
      <Card className="mb-6">
        <CardBody className="flex items-center gap-3 pt-4 text-sm text-muted">
          <Link2 className="size-5 shrink-0" aria-hidden />
          Jadwalkan rapat untuk mendapatkan tautan undangan yang dibagikan ke peserta.
        </CardBody>
      </Card>
    )
  }

  // Tautan mengikuti alamat yang sedang dibuka Admin (localhost / IP jaringan / domain).
  const url = meeting.share_path ? `${window.location.origin}${meeting.share_path}` : meeting.share_url
  const isLocal = ['localhost', '127.0.0.1'].includes(window.location.hostname)
  const message = shareMessage(meeting, info?.institution_name, url)
  const reminder = reminderMessage(meeting, url)
  return (
    <Card className="mb-6 border-cobalt-600/30">
      <CardBody className="pt-4">
        <p className="flex items-center gap-2 font-semibold"><Link2 className="size-5 text-cobalt-600" aria-hidden /> Tautan undangan rapat</p>
        <p className="mt-0.5 text-[13px] text-muted">
          Bagikan tautan ke semua peserta, atau tampilkan QR di ruang rapat. Peserta memindai/membuka tautan, memilih namanya, lalu menekan Absen sekarang.
        </p>
        <p className="mt-3 rounded-lg bg-paper px-3 py-2 text-sm break-all select-all">{url}</p>
        {isLocal && (
          <p className="mt-2 flex items-start gap-2 rounded-lg bg-warn-50 px-3 py-2 text-[13px] text-warn-600">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            Tautan memakai alamat &quot;localhost&quot; yang tidak bisa dibuka dari HP peserta. Buka aplikasi ini lewat alamat jaringan
            (mis. http://192.168.x.x:5173) atau domain sekolah, lalu salin tautannya dari sana.
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setShowQr(true)}><QrCode aria-hidden /> Tampilkan QR absen</Button>
          <Button size="sm" variant="outline" onClick={() => copyText(url, 'Tautan disalin.')}><Copy aria-hidden /> Salin tautan</Button>
          <Button size="sm" variant="outline" onClick={() => copyText(message, 'Pesan undangan disalin.')}><Copy aria-hidden /> Salin pesan</Button>
          <Button size="sm" variant="outline" asChild>
            <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer"><MessageCircle aria-hidden /> Bagikan ke WhatsApp</a>
          </Button>
          <Button size="sm" variant="outline" onClick={() => copyText(reminder, 'Pesan pengingat disalin.')}><BellRing aria-hidden /> Salin pengingat</Button>
          <Button size="sm" variant="ghost" asChild>
            <a href={url} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden /> Buka</a>
          </Button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
          <Button size="sm" variant="outline" asChild>
            <a href={`${url}?cetak=1`} target="_blank" rel="noopener noreferrer"><Printer aria-hidden /> Cetak undangan</a>
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link to={`/meetings/${meeting.id}/daftar-hadir`}><ClipboardList aria-hidden /> Cetak daftar hadir</Link>
          </Button>
        </div>
      </CardBody>

      <Dialog open={showQr} onOpenChange={setShowQr}>
        <DialogContent size="lg" title="QR absen rapat" description="Tampilkan di layar ruang rapat atau cetak. Peserta memindai dengan kamera ponsel lalu absen sendiri.">
          <div ref={qrRef} className="flex flex-col items-center gap-4 rounded-xl bg-white p-6 text-center">
            <p className="text-lg font-bold text-ink-900">{meeting.title}</p>
            <QRCodeSVG value={url} size={320} level="M" marginSize={2} className="h-auto w-full max-w-[min(70vh,420px)]" title="QR absen rapat" />
            <p className="text-sm text-muted">Pindai → pilih nama → Absen sekarang</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => copyText(url, 'Tautan disalin.')}>Salin tautan</Button>
            <Button onClick={() => qrRef.current?.requestFullscreen?.()}><Maximize2 aria-hidden /> Layar penuh</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
