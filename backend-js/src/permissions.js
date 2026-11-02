/**
 * Sumber tunggal definisi role & permission (padanan config/permissions.php).
 * Dibaca oleh seeder RolePermission. Otorisasi tetap ditegakkan di backend.
 */
export const roles = {
  admin: { display_name: 'Admin', description: 'Pengelola rapat dan master data' },
  pimpinan: { display_name: 'Pimpinan', description: 'Memimpin rapat dan menyetujui notulensi' },
  notulis: { display_name: 'Notulis', description: 'Menyusun notulensi dan keputusan rapat' },
  peserta: { display_name: 'Peserta', description: 'Peserta rapat' },
}

// name => [display_name, group, roles[]]
export const permissions = {
  'dashboard.view': ['Melihat dashboard statistik', 'dashboard', ['admin', 'pimpinan']],

  'meetings.view_all': ['Melihat semua rapat', 'meetings', ['admin']],
  'meetings.view_assigned': ['Melihat rapat yang melibatkan dirinya', 'meetings', ['admin', 'pimpinan', 'notulis', 'peserta']],
  'meetings.create': ['Membuat rapat', 'meetings', ['admin']],
  'meetings.update': ['Mengubah jadwal rapat', 'meetings', ['admin']],
  'meetings.cancel': ['Membatalkan rapat', 'meetings', ['admin']],
  'meetings.delete': ['Menghapus rapat draft', 'meetings', ['admin']],
  'participants.manage': ['Mengelola peserta rapat', 'meetings', ['admin']],

  'invitations.send': ['Membagikan tautan undangan rapat', 'invitations', ['admin']],

  'attendance.view': ['Melihat absensi rapat', 'attendance', ['admin', 'pimpinan']],
  'attendance.correct': ['Mengoreksi absensi', 'attendance', ['admin']],
  'attendance.checkin': ['Melakukan check-in', 'attendance', ['admin', 'pimpinan', 'notulis', 'peserta']],

  'minutes.view': ['Melihat notulensi (semua status)', 'minutes', ['admin', 'pimpinan', 'notulis']],
  'minutes.write': ['Membuat & mengedit draft notulensi', 'minutes', ['admin', 'notulis']],
  'minutes.submit': ['Mengajukan notulensi untuk persetujuan', 'minutes', ['admin', 'notulis']],
  'minutes.approve': ['Menyetujui / meminta revisi notulensi', 'minutes', ['pimpinan']],
  'minutes.publish': ['Menerbitkan notulensi', 'minutes', ['admin']],
  'minutes.read_published': ['Membaca notulensi terbit', 'minutes', ['admin', 'pimpinan', 'notulis', 'peserta']],

  'decisions.manage': ['Mencatat keputusan rapat', 'decisions', ['admin', 'notulis']],
  'followups.view_all': ['Memantau semua tindak lanjut', 'followups', ['admin', 'pimpinan']],
  'followups.manage': ['Mengelola tugas tindak lanjut', 'followups', ['admin']],
  'followups.view_own': ['Melihat & memperbarui tugas sendiri', 'followups', ['admin', 'pimpinan', 'notulis', 'peserta']],

  'reports.view': ['Melihat laporan', 'reports', ['admin', 'pimpinan']],
  'reports.export': ['Mengekspor laporan PDF/Excel', 'reports', ['admin']],

  'users.manage': ['Mengelola pengguna', 'master', ['admin']],
  'master.manage': ['Mengelola departemen & jabatan', 'master', ['admin']],
  'audit.view': ['Melihat audit log', 'master', ['admin']],
}
