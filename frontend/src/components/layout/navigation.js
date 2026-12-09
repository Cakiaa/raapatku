import {
  BarChart3, CalendarDays, ClipboardList, FileText, Home, LayoutDashboard, ListChecks, ScrollText, Settings, Users, Video,
} from 'lucide-react'

/**
 * Menu sidebar. `permission` menentukan siapa yang melihatnya (hanya UX —
 * backend tetap menolak dengan 403). Absensi dikelola per rapat (tab Absensi); menu Daftar hadir merangkum semua rapat.
 */
export const NAV_SECTIONS = [
  {
    label: 'Utama',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, permission: 'dashboard.view' },
      { to: '/beranda', label: 'Beranda', icon: Home, hideWhen: 'dashboard.view' },
      { to: '/meetings', label: 'Rapat', icon: Video, permission: 'meetings.view_assigned' },
      { to: '/calendar', label: 'Kalender', icon: CalendarDays, permission: 'meetings.view_assigned' },
    ],
  },
  {
    label: 'Pelaksanaan',
    items: [
      { to: '/daftar-hadir', label: 'Daftar hadir', icon: ClipboardList, permission: 'attendance.view' },
      { to: '/minutes', label: 'Notulensi', icon: FileText, permission: 'minutes.read_published' },
      { to: '/follow-ups', label: 'Tindak lanjut', icon: ListChecks, permission: 'followups.view_own' },
    ],
  },
  {
    label: 'Administrasi',
    items: [
      { to: '/reports', label: 'Laporan', icon: BarChart3, permission: 'reports.view' },
      { to: '/participants', label: 'Pengguna', icon: Users, permission: 'users.manage' },
      { to: '/settings', label: 'Pengaturan', icon: Settings, permission: 'master.manage' },
      { to: '/audit-logs', label: 'Audit log', icon: ScrollText, permission: 'audit.view' },
    ],
  },
]

/** Semua tahap sudah dibangun. */
export const COMPLETED_STAGE = 12

export function visibleSections(hasPermission) {
  return NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter(
      (item) => (!item.permission || hasPermission(item.permission)) && !(item.hideWhen && hasPermission(item.hideWhen)),
    ),
  })).filter((section) => section.items.length > 0)
}
