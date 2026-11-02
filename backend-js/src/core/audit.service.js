import { Injectable, Dependencies } from '@nestjs/common'
import { PrismaService, json } from './prisma.service'
import { currentRequest } from './request-context'

/**
 * Pencatat jejak audit untuk aksi penting (login, perubahan rapat, koreksi absensi, persetujuan notulensi).
 *
 * @example audit.log('meeting.created', { type: Morph.Meeting, id }, { new: {...} })
 */
@Injectable()
@Dependencies(PrismaService)
export class AuditLogger {
  constructor(prisma) {
    this.prisma = prisma
  }

  /**
   * @param {string} action
   * @param {{type: string, id: number}|null} auditable
   * @param {{old?: object, new?: object, userId?: number|null}} options
   */
  async log(action, auditable = null, { old: oldValues = {}, new: newValues = {}, userId } = {}) {
    const req = currentRequest()
    const empty = (v) => !v || (typeof v === 'object' && Object.keys(v).length === 0)
    return this.prisma.db.auditLog.create({
      data: {
        user_id: userId !== undefined ? userId : (req?.user?.id ?? null),
        action,
        auditable_type: auditable?.type ?? null,
        auditable_id: auditable?.id ?? null,
        old_values: json(empty(oldValues) ? null : oldValues),
        new_values: json(empty(newValues) ? null : newValues),
        ip_address: req?.ip ?? null,
        user_agent: String(req?.get?.('User-Agent') ?? '').slice(0, 500) || null,
      },
    })
  }
}
