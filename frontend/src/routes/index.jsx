import { lazy, Suspense } from 'react'
import { createBrowserRouter } from 'react-router-dom'
import AppLayout from '@/layouts/AppLayout'
import NotFoundPage from '@/pages/errors/NotFoundPage'
import { FullPageLoader } from '@/components/ui/full-page-loader'
import { Skeleton } from '@/components/ui/skeleton'
import { GuestOnly, HomeRedirect, RequireAuth, RequirePermission } from './guards'

// Halaman dimuat terpisah (code splitting) agar halaman undangan & login tetap ringan di ponsel.
const LoginPage = lazy(() => import('@/pages/auth/LoginPage'))
const DashboardPage = lazy(() => import('@/pages/dashboard/DashboardPage'))
const HomePage = lazy(() => import('@/pages/home/HomePage'))
const ProfilePage = lazy(() => import('@/pages/home/ProfilePage'))
const MeetingsPage = lazy(() => import('@/pages/meetings/MeetingsPage'))
const MeetingFormPage = lazy(() => import('@/pages/meetings/MeetingFormPage'))
const MeetingDetailPage = lazy(() => import('@/pages/meetings/MeetingDetailPage'))
const CalendarPage = lazy(() => import('@/pages/meetings/CalendarPage'))
const MinutesPage = lazy(() => import('@/pages/minutes/MinutesPage'))
const MinuteEditorPage = lazy(() => import('@/pages/minutes/MinuteEditorPage'))
const FollowUpsPage = lazy(() => import('@/pages/follow-ups/FollowUpsPage'))
const ReportsPage = lazy(() => import('@/pages/reports/ReportsPage'))
const UsersPage = lazy(() => import('@/pages/participants/UsersPage'))
const SettingsPage = lazy(() => import('@/pages/settings/SettingsPage'))
const AuditLogPage = lazy(() => import('@/pages/settings/AuditLogPage'))
const MeetingLinkPage = lazy(() => import('@/pages/invitations/MeetingLinkPage'))
const AttendanceSheetPage = lazy(() => import('@/pages/attendance/AttendanceSheetPage'))
const AttendanceListPage = lazy(() => import('@/pages/attendance/AttendanceListPage'))

const InlineLoader = () => (
  <div className="space-y-4" role="status" aria-label="Memuat halaman">
    <Skeleton className="h-8 w-64" />
    <Skeleton className="h-72 rounded-xl" />
  </div>
)

const page = (Component, fallback = <InlineLoader />) => (
  <Suspense fallback={fallback}>
    <Component />
  </Suspense>
)

const guarded = (permission, Component) => <RequirePermission permission={permission}>{page(Component)}</RequirePermission>

export const routes = [
  // Publik: tautan/QR rapat yang dibagikan Admin ke semua peserta (undangan + absen mandiri).
  { path: '/rapat/:token', element: page(MeetingLinkPage, <FullPageLoader label="Memuat undangan…" />) },
  {
    element: <GuestOnly />,
    children: [{ path: '/login', element: page(LoginPage, <FullPageLoader />) }],
  },
  {
    element: <RequireAuth />,
    children: [
      // Dokumen cetak: tanpa sidebar/header aplikasi.
      { path: '/meetings/:id/daftar-hadir', element: guarded('attendance.view', AttendanceSheetPage) },
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <HomeRedirect /> },
          { path: 'dashboard', element: guarded('dashboard.view', DashboardPage) },
          { path: 'beranda', element: page(HomePage) },
          { path: 'profil', element: page(ProfilePage) },
          { path: 'meetings', element: guarded('meetings.view_assigned', MeetingsPage) },
          { path: 'meetings/new', element: guarded('meetings.create', MeetingFormPage) },
          { path: 'meetings/:id', element: guarded('meetings.view_assigned', MeetingDetailPage) },
          { path: 'meetings/:id/edit', element: guarded('meetings.update', MeetingFormPage) },
          { path: 'meetings/:id/minutes', element: guarded('meetings.view_assigned', MinuteEditorPage) },
          { path: 'calendar', element: guarded('meetings.view_assigned', CalendarPage) },
          { path: 'daftar-hadir', element: guarded('attendance.view', AttendanceListPage) },
          { path: 'minutes', element: guarded('minutes.read_published', MinutesPage) },
          { path: 'follow-ups', element: guarded('followups.view_own', FollowUpsPage) },
          { path: 'reports', element: guarded('reports.view', ReportsPage) },
          { path: 'participants', element: guarded('users.manage', UsersPage) },
          { path: 'settings', element: guarded('master.manage', SettingsPage) },
          { path: 'audit-logs', element: guarded('audit.view', AuditLogPage) },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]

export const router = createBrowserRouter(routes)
