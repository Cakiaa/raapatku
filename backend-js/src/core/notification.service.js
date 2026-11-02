import { Injectable, Dependencies } from '@nestjs/common'
import { PrismaService } from './prisma.service'
import { uuid } from './crypto'
import { now } from './dates'
import { Morph } from '../enums'

/**
 * Notifikasi aplikasi (tabel notifications, format Laravel database notification).
 * Pola data { title, body, url } dipakai semua modul agar UI lonceng konsisten.
 */
@Injectable()
@Dependencies(PrismaService)
export class NotificationService {
  constructor(prisma) {
    this.prisma = prisma
  }

  /** Kirim SystemMessage ke daftar user id (duplikat & kosong diabaikan). */
  async send(userIds, title, body = null, url = null) {
    const ids = [...new Set((userIds ?? []).filter(Boolean).map(Number))]
    if (!ids.length) return 0
    const users = await this.prisma.db.user.findMany({ where: { id: { in: ids }, deleted_at: null }, select: { id: true } })
    if (!users.length) return 0
    const ts = now()
    await this.prisma.db.notification.createMany({
      data: users.map((u) => ({
        id: uuid(),
        type: Morph.SystemMessage,
        notifiable_type: Morph.User,
        notifiable_id: u.id,
        data: JSON.stringify({ title, body, url }),
        created_at: ts,
        updated_at: ts,
      })),
    })
    return users.length
  }
}
