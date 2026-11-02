import { config } from '../config'
import { iso, fmt } from '../core/dates'
import { can, canApproveMinute } from '../core/gate'
import { AttendanceStatus, MinuteStatus } from '../enums'
import { categoryLabel } from '../services/meeting-labels'
import { MeetingLinkService, meetingShareUrl } from '../services/meeting-link.service'
import { letterNumber } from '../services/meeting-letter'

/** UserResource. `user` adalah pengguna terhidrasi (roles, department, position). */
export function presentUser(user, viewer) {
  const isSelf = viewer?.id === user.id
  const out = {
    id: user.id,
    name: user.name,
    email: user.email,
    nip: user.nip,
  }
  if (isSelf || can(viewer, 'users.manage')) out.phone = user.phone
  out.is_active = user.is_active
  if ('department' in user) out.department = user.department ? { id: user.department.id, name: user.department.name } : null
  if ('position' in user) out.position = user.position ? { id: user.position.id, name: user.position.name } : null
  if (Array.isArray(user.roles)) out.roles = user.roles.map((r) => ({ name: r.name, display_name: r.display_name }))
  // Daftar izin hanya untuk menyesuaikan UI. Otorisasi sesungguhnya tetap di backend.
  if (isSelf) out.permissions = [...(user.permissions ?? [])]
  out.last_login_at = iso(user.last_login_at)
  return out
}

export const presentDepartment = (d) => ({
  id: d.id,
  code: d.code,
  name: d.name,
  description: d.description,
  is_active: d.is_active,
  ...(d._count ? { users_count: d._count.users } : {}),
})

export const presentPosition = (p) => ({
  id: p.id,
  code: p.code,
  name: p.name,
  level: p.level,
  is_active: p.is_active,
  ...(p._count ? { users_count: p._count.users } : {}),
})

/** MeetingListResource */
export function presentMeetingListItem(m, viewer) {
  const mine = Array.isArray(m.participants) ? m.participants.find((p) => p.user_id === viewer.id) : null
  return {
    id: m.id,
    code: m.code,
    title: m.title,
    category: m.category,
    category_label: categoryLabel(m.category),
    start_at: iso(m.start_at),
    end_at: iso(m.end_at),
    timezone: m.timezone,
    type: m.type,
    status: m.status,
    location: m.room || m.location,
    leader: m.leader?.name ?? null,
    participants_count: m._count?.participants ?? null,
    attended_count: m._count?.attendances ?? null,
    my_participation: mine
      ? { is_required: mine.is_required, confirmation_status: mine.confirmation_status, attendance_status: mine.attendance?.status ?? null }
      : null,
  }
}

/** Relasi untuk detail rapat (MeetingController::loadDetail). */
export const meetingDetailInclude = {
  leader: { select: { id: true, name: true } },
  moderator: { select: { id: true, name: true } },
  minute_taker: { select: { id: true, name: true } },
  creator: { select: { id: true, name: true } },
  participants: {
    orderBy: [{ is_required: 'desc' }, { id: 'asc' }],
    include: {
      user: {
        select: {
          id: true, name: true, phone: true, position_id: true, department_id: true,
          position: { select: { id: true, name: true } }, department: { select: { id: true, name: true } },
        },
      },
      attendance: true,
    },
  },
  attachments: { where: { deleted_at: null }, orderBy: { id: 'asc' } },
  minute: true,
}

/**
 * MeetingResource. Hanya dikirim ke pengguna yang lolos policy view.
 * Peserta biasa hanya melihat daftar nama; status & kontak hanya untuk Admin/Pimpinan rapat.
 */
export async function presentMeeting(m, viewer, { gate, attendance }) {
  const tz = m.timezone
  const local = (d, f = 'yyyy-MM-dd HH:mm') => (d ? fmt(d, tz, f) : null)
  const canSeeAll = can(viewer, 'meetings.view_all') || (await gate.allows(viewer, 'viewAttendance', m))
  const participants = Array.isArray(m.participants) ? m.participants : []
  const mine = participants.find((p) => p.user_id === viewer.id)
  const person = (u) => (u ? { id: u.id, name: u.name } : null)
  const minute = m.minute && !m.minute.deleted_at ? m.minute : null

  const out = {
    id: m.id,
    code: m.code,
    title: m.title,
    category: m.category,
    category_label: categoryLabel(m.category),
    agenda: m.agenda,
    description: m.description,
    date: local(m.start_at, 'yyyy-MM-dd'),
    start_time: local(m.start_at, 'HH:mm'),
    end_time: local(m.end_at, 'HH:mm'),
    start_at: iso(m.start_at),
    end_at: iso(m.end_at),
    timezone: tz,
    type: m.type,
    online_platform: m.online_platform,
    online_link: m.online_link,
    location: m.location,
    room: m.room,
    leader: person(m.leader),
    moderator: person(m.moderator),
    minute_taker: person(m.minute_taker),
    confirmation_deadline: iso(m.confirmation_deadline),
    confirmation_deadline_local: local(m.confirmation_deadline),
    attendance_open_at: iso(m.attendance_open_at),
    attendance_open_local: local(m.attendance_open_at),
    attendance_close_at: iso(m.attendance_close_at),
    attendance_close_local: local(m.attendance_close_at),
    late_tolerance_minutes: m.late_tolerance_minutes,
    notes: m.notes,
    status: m.status,
    cancelled_at: iso(m.cancelled_at),
    cancel_reason: m.cancel_reason,
    // Satu tautan undangan untuk semua peserta; hanya Admin yang melihat & membagikannya.
    share_url: can(viewer, 'invitations.send') && m.status !== 'draft' ? meetingShareUrl(m) : null,
    // Path saja: frontend menggabungkannya dengan origin yang sedang dibuka (localhost / IP LAN / domain).
    share_path: can(viewer, 'invitations.send') && m.status !== 'draft' ? `/rapat/${MeetingLinkService.make('meeting', m.id)}` : null,
    letter_number: m.letter_number ?? null,
    letter_number_display: letterNumber(m),
    letter_nature: m.letter_nature ?? 'biasa',
    letter_attachment: m.letter_attachment ?? null,
  }
  if ('creator' in m) out.created_by = m.creator?.name ?? null
  out.created_at = iso(m.created_at)
  out.updated_at = iso(m.updated_at)

  if (Array.isArray(m.participants)) {
    out.participants = participants.map((p) => ({
      id: p.id,
      user: {
        id: p.user.id,
        name: p.user.name,
        position: p.user.position?.name ?? null,
        department: p.user.department?.name ?? null,
      },
      is_required: p.is_required,
      meeting_role: p.meeting_role,
      confirmation_status: canSeeAll ? p.confirmation_status : null,
      confirmed_at: canSeeAll ? iso(p.confirmed_at) : null,
      confirmation_note: canSeeAll ? p.confirmation_note : null,
      attendance:
        canSeeAll && p.attendance
          ? {
              id: p.attendance.id,
              status: p.attendance.status,
              checked_in_at: iso(p.attendance.checked_in_at),
              method: p.attendance.method,
              corrected: p.attendance.corrected_at !== null,
              correction_reason: p.attendance.correction_reason,
            }
          : null,
    }))

    if (canSeeAll) {
      out.summary = {
        participants: participants.length,
        required: participants.filter((p) => p.is_required).length,
        confirmed_attending: participants.filter((p) => p.confirmation_status === 'attending').length,
        confirmed_not_attending: participants.filter((p) => p.confirmation_status === 'not_attending').length,
        confirmation_pending: participants.filter((p) => p.confirmation_status === 'pending').length,
        attended: participants.filter((p) => AttendanceStatus.countsAsAttended(p.attendance?.status)).length,
        not_checked_in: participants.filter((p) => !p.attendance || p.attendance.status === 'not_checked_in').length,
      }
    }
  }

  out.my_participation = mine
    ? {
        id: mine.id,
        is_required: mine.is_required,
        meeting_role: mine.meeting_role,
        confirmation_status: mine.confirmation_status,
        confirmation_note: mine.confirmation_note,
        attendance_status: mine.attendance?.status ?? 'not_checked_in',
        checked_in_at: iso(mine.attendance?.checked_in_at),
      }
    : null

  out.attendance_window = attendance.windowState(m)
  if (Array.isArray(m.attachments)) {
    out.attachments = m.attachments
      .filter((a) => a.attachable_type === null)
      .map((a) => ({ id: a.id, name: a.original_name, mime_type: a.mime_type, size: a.size, created_at: iso(a.created_at) }))
  }
  if ('minute' in m) out.minute = minute ? { id: minute.id, status: minute.status } : null

  out.can = {
    update: await gate.allows(viewer, 'update', m),
    cancel: await gate.allows(viewer, 'cancel', m),
    delete: await gate.allows(viewer, 'delete', m),
    manage_participants: await gate.allows(viewer, 'manageParticipants', m),
    send_invitations: await gate.allows(viewer, 'sendInvitations', m),
    view_attendance: await gate.allows(viewer, 'viewAttendance', m),
    correct_attendance: await gate.allows(viewer, 'correctAttendance', m),
    view_minutes: await gate.allows(viewer, 'viewMinutes', m),
    write_minutes: await gate.allows(viewer, 'writeMinutes', m),
  }
  return out
}

/** Relasi untuk MinuteResource (MinuteController::load). */
/** MinuteResource */
export async function presentMinute(minute, viewer, { gate, minutes, prisma }) {
  const meeting = minute.meeting
  const tz = meeting.timezone
  const items = Array.isArray(minute.action_items) ? minute.action_items : []
  const ids = [...new Set(items.map((a) => Number(a?.assignee_id)).filter(Boolean))]
  const users = ids.length ? await prisma.db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : []
  const names = Object.fromEntries(users.map((u) => [u.id, u.name]))
  const isLeader = viewer.id === meeting.leader_id
  const canWrite = await gate.allows(viewer, 'writeMinutes', meeting)
  const status = minute.status

  return {
    id: minute.id,
    status,
    template: minute.template,
    version: minute.version,
    discussion_summary: minute.discussion_summary,
    issues: minute.issues,
    proposals: minute.proposals,
    conclusion: minute.conclusion,
    attendance_notes: minute.attendance_notes,
    decisions: minute.decisions.map((d) => ({ id: d.id, title: d.title, description: d.description })),
    action_items: items.map((a) => ({ ...a, assignee_name: a.assignee_name ?? names[Number(a?.assignee_id)] ?? null })),
    attendance: await minutes.attendanceLists(meeting),
    minute_taker: minute.minute_taker?.name ?? null,
    submitted_at: iso(minute.submitted_at),
    approved_by: minute.approver?.name ?? null,
    approved_at: iso(minute.approved_at),
    revision_note: minute.revision_note,
    published_at: iso(minute.published_at),
    archived_at: iso(minute.archived_at),
    updated_at: iso(minute.updated_at),
    meeting: {
      id: meeting.id,
      code: meeting.code,
      title: meeting.title,
      agenda: meeting.agenda,
      start_at: iso(meeting.start_at),
      end_at: iso(meeting.end_at),
      date_local: fmt(meeting.start_at, tz, 'yyyy-MM-dd'),
      timezone: tz,
      type: meeting.type,
      location: [meeting.room, meeting.location].filter(Boolean).join(', ').trim() || null,
      online_platform: meeting.online_platform,
      leader: meeting.leader?.name ?? null,
      status: meeting.status,
    },
    can: {
      edit: canWrite && MinuteStatus.isEditable(status),
      submit: can(viewer, 'minutes.submit') && canWrite && MinuteStatus.canTransitionTo(status, 'pending_approval'),
      approve: canApproveMinute(viewer, meeting) && MinuteStatus.canTransitionTo(status, 'approved'),
      request_revision: canApproveMinute(viewer, meeting) && MinuteStatus.canTransitionTo(status, 'revision_required'),
      publish: can(viewer, 'minutes.publish') && MinuteStatus.canTransitionTo(status, 'published'),
      view_revisions: (await gate.allows(viewer, 'viewAttendance', meeting)) || canWrite || isLeader,
      export: true,
    },
  }
}

export const institution = () => config.rapatku.institution_name
