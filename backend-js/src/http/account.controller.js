import { Bind, Controller, Dependencies } from '@nestjs/common'
import { config } from '../config'
import { PrismaService } from '../core/prisma.service'
import { Auth, Can } from '../core/guards'
import { notFound } from '../core/http-errors'
import { endOfDay, iso, now, startOfDay } from '../core/dates'
import { filled, toInt, validate } from '../core/validator'
import { paginate, shortMeta } from '../core/pagination'
import {
  AttendanceStatus, ConfirmationStatus, MeetingStatus, MeetingType, Morph, MinuteStatus, TaskPriority, TaskStatus, classBasename,
} from '../enums'
import { DashboardService } from '../services/dashboard.service'
import { Get, Post, RequestArg } from './routes'

/** Label & opsi enum untuk frontend agar tidak diduplikasi secara hardcode. */
@Controller('api/v1/references')
export class ReferenceController {
  @Get('')
  @Auth()
  index() {
    return {
      data: {
        institution_name: config.rapatku.institution_name,
        timezone: config.rapatku.timezone,
        meeting_categories: Object.entries(config.rapatku.meeting.categories).map(([value, label]) => ({ value, label })),
        meeting_platforms: config.rapatku.meeting.platforms,
        meeting_types: MeetingType.options(),
        meeting_statuses: MeetingStatus.options(),
        confirmation_statuses: ConfirmationStatus.options(),
        attendance_statuses: AttendanceStatus.options(),
        minute_statuses: MinuteStatus.options(),
        task_statuses: TaskStatus.options(),
        task_priorities: TaskPriority.options(),
      },
    }
  }
}

/** Notifikasi aplikasi milik pengguna yang login. */
@Controller('api/v1/notifications')
@Dependencies(PrismaService)
export class NotificationController {
  constructor(prisma) {
    this.prisma = prisma
  }

  mine(user) {
    return { notifiable_type: Morph.User, notifiable_id: user.id }
  }

  @Get('')
  @Auth()
  @Bind(RequestArg())
  async index(req) {
    const db = this.prisma.db
    const items = await db.notification.findMany({ where: this.mine(req.user), orderBy: [{ created_at: 'desc' }, { id: 'desc' }], take: 20 })
    const unread = await db.notification.count({ where: { ...this.mine(req.user), read_at: null } })
    return {
      data: items.map((n) => ({
        id: n.id,
        type: classBasename(n.type),
        data: safeJson(n.data),
        read_at: iso(n.read_at),
        created_at: iso(n.created_at),
      })),
      meta: { unread_count: unread },
    }
  }

  @Post('read-all')
  @Auth()
  @Bind(RequestArg())
  async markAllRead(req) {
    await this.prisma.db.notification.updateMany({ where: { ...this.mine(req.user), read_at: null }, data: { read_at: now() } })
    return { message: 'Semua notifikasi ditandai dibaca.' }
  }

  @Post(':id/read')
  @Auth()
  @Bind(RequestArg())
  async markRead(req) {
    const { id } = req.params
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound()
    // Query lewat pemilik: notifikasi milik orang lain menghasilkan 404.
    const n = await this.prisma.db.notification.findFirst({ where: { id, ...this.mine(req.user) } })
    if (!n) notFound()
    if (!n.read_at) await this.prisma.db.notification.update({ where: { id }, data: { read_at: now() } })
    return { message: 'Notifikasi ditandai dibaca.' }
  }
}

const safeJson = (text) => {
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

@Controller('api/v1/dashboard')
@Dependencies(DashboardService)
export class DashboardController {
  constructor(dashboard) {
    this.dashboard = dashboard
  }

  @Get('')
  @Auth()
  @Can('dashboard.view')
  @Bind(RequestArg())
  async index(req) {
    return { data: await this.dashboard.build(req.user) }
  }
}

@Controller('api/v1/audit-logs')
@Dependencies(PrismaService)
export class AuditLogController {
  constructor(prisma) {
    this.prisma = prisma
  }

  @Get('')
  @Auth()
  @Can('audit.view')
  @Bind(RequestArg())
  async index(req) {
    const q = req.query
    await validate(q, {
      action: ['nullable', 'string', 'max:100'],
      user_id: ['nullable', 'integer'],
      from: ['nullable', 'date_format:Y-m-d'],
      to: ['nullable', 'date_format:Y-m-d'],
      q: ['nullable', 'string', 'max:100'],
    })
    const tz = config.rapatku.timezone
    const created = {}
    if (filled(q.from)) created.gte = startOfDay(q.from, tz)
    if (filled(q.to)) created.lte = endOfDay(q.to, tz)
    const where = {
      ...(filled(q.action) ? { action: { startsWith: q.action } } : {}),
      ...(filled(q.user_id) ? { user_id: toInt(q.user_id) } : {}),
      ...(Object.keys(created).length ? { created_at: created } : {}),
      ...(filled(q.q) ? { user: { is: { name: { contains: q.q } } } } : {}),
    }
    const page = await paginate(this.prisma.db.auditLog, { where, include: { user: { select: { id: true, name: true } } }, orderBy: { id: 'desc' } }, req, 30)
    return {
      data: page.items.map((l) => ({
        id: l.id,
        action: l.action,
        user: l.user?.name ?? 'Sistem',
        subject: l.auditable_type ? `${classBasename(l.auditable_type)} #${l.auditable_id}` : null,
        old_values: l.old_values,
        new_values: l.new_values,
        ip_address: l.ip_address,
        created_at: iso(l.created_at),
      })),
      meta: shortMeta(page.meta),
    }
  }
}
