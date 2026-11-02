import { Injectable, Dependencies } from '@nestjs/common'
import { config } from '../config'
import { fmt } from '../core/dates'
import { PrismaService } from '../core/prisma.service'

export const LETTER_NATURES = ['biasa', 'penting', 'segera', 'rahasia']
const NATURE_LABEL = { biasa: 'Biasa', penting: 'Penting', segera: 'Segera', rahasia: 'Rahasia' }
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII']

/** Nomor surat: isian Admin, atau dibuat dari LETTER_NUMBER_FORMAT dengan urutan dari kode rapat (RPT-YYYYMM-NNNN). */
export function letterNumber(meeting) {
  if (meeting.letter_number) return meeting.letter_number
  const tz = meeting.timezone
  const seq = /-(\d+)$/.exec(meeting.code ?? '')?.[1] ?? String(meeting.id).padStart(4, '0')
  const month = Number(fmt(meeting.created_at ?? meeting.start_at, tz, 'M'))
  return config.rapatku.letter.number_format
    .replaceAll('{seq}', seq.replace(/^0+(?=\d{3})/, ''))
    .replaceAll('{month_roman}', ROMAN[month - 1])
    .replaceAll('{month}', String(month).padStart(2, '0'))
    .replaceAll('{year}', fmt(meeting.created_at ?? meeting.start_at, tz, 'yyyy'))
}

export const natureLabel = (nature) => NATURE_LABEL[nature] ?? 'Biasa'

/** Kop surat dari .env (baris kosong tidak ditampilkan). */
export function letterhead() {
  const l = config.rapatku.letter
  return {
    institution_name: config.rapatku.institution_name,
    parent: l.parent || null,
    address: l.address || null,
    phone: l.phone || null,
    email: l.email || null,
    website: l.website || null,
    city: l.city || null,
  }
}

/** Data surat yang sama untuk undangan publik, detail rapat (Admin), dan daftar hadir. */
@Injectable()
@Dependencies(PrismaService)
export class MeetingLetterService {
  constructor(prisma) {
    this.prisma = prisma
  }

  /** Penanda tangan: pejabat ber-jabatan LETTER_SIGNER_POSITION (mis. Kepala Sekolah), atau pimpinan rapat. */
  async signer(meeting) {
    const position = config.rapatku.letter.signer_position
    const official = position
      ? await this.prisma.db.user.findFirst({
          where: { deleted_at: null, is_active: true, position: { is: { name: position } } },
          select: { name: true, nip: true },
          orderBy: { id: 'asc' },
        })
      : null
    if (official) return { title: `${position} ${config.rapatku.institution_name}`, name: official.name, nip: official.nip }
    const leader = meeting.leader_id
      ? await this.prisma.db.user.findUnique({ where: { id: meeting.leader_id }, select: { name: true, nip: true } })
      : null
    return { title: 'Pimpinan Rapat', name: leader?.name ?? config.rapatku.institution_name, nip: leader?.nip ?? null }
  }

  async present(meeting) {
    return {
      ...letterhead(),
      number: letterNumber(meeting),
      nature: natureLabel(meeting.letter_nature),
      attachment: meeting.letter_attachment || '-',
      opening: config.rapatku.invitation.opening || null,
      closing: config.rapatku.invitation.closing || null,
      signer: await this.signer(meeting),
    }
  }
}
