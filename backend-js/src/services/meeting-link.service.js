import { Injectable } from '@nestjs/common'
import { config } from '../config'
import { hmacSha256, safeEqual } from '../core/crypto'

const SIGNATURE_LENGTH = 32

/**
 * Tautan rapat (satu untuk semua peserta, juga isi QR absen).
 * Token = "<id>-<HMAC-SHA256 APP_KEY>" — tidak perlu kolom baru di database.
 */
@Injectable()
export class MeetingLinkService {
  static sign(purpose, id) {
    if (!config.app.key) throw new Error('APP_KEY belum diatur. Jalankan: npm run key:generate')
    return hmacSha256(`rapatku:${purpose}:${id}`, config.app.key).slice(0, SIGNATURE_LENGTH)
  }

  static make(purpose, id) {
    return `${id}-${MeetingLinkService.sign(purpose, id)}`
  }

  /** @returns {number|null} id bila tanda tangan valid. */
  static verify(purpose, token) {
    const match = /^(\d{1,19})-([0-9a-f]+)$/.exec(String(token ?? ''))
    if (!match) return null
    const id = Number(match[1])
    if (!Number.isSafeInteger(id) || id <= 0) return null
    return safeEqual(MeetingLinkService.sign(purpose, id), match[2]) ? id : null
  }

  meetingToken(meeting) {
    return MeetingLinkService.make('meeting', meeting.id)
  }

  meetingUrl(meeting) {
    return meetingShareUrl(meeting)
  }

  meetingIdFrom(token) {
    return MeetingLinkService.verify('meeting', token)
  }
}

/** Tautan undangan rapat yang dibagikan Admin ke semua peserta. */
export const meetingShareUrl = (meeting) => `${config.rapatku.frontend_url}/rapat/${MeetingLinkService.make('meeting', meeting.id)}`
