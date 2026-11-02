import { describe, expect, it } from 'vitest'
import { safeRedirect } from '@/routes/guards'
import { dateParts, formatTimeRange, initials } from '@/lib/format'
import { visibleSections } from '@/components/layout/navigation'

describe('safeRedirect', () => {
  it('hanya menerima path internal', () => {
    expect(safeRedirect('%2Fdashboard')).toBe('/dashboard')
    expect(safeRedirect('%2F%2Fevil.example')).toBeNull()
    expect(safeRedirect('https%3A%2F%2Fevil.example')).toBeNull()
    expect(safeRedirect(null)).toBeNull()
  })
})

describe('format', () => {
  it('memakai zona waktu rapat, bukan zona browser', () => {
    // 06:00 UTC = 13:00 WIB
    expect(formatTimeRange('2026-10-22T06:00:00Z', '2026-10-22T08:00:00Z', 'Asia/Jakarta')).toBe('13:00–15:00 WIB')
    expect(dateParts('2026-10-22T18:00:00Z', 'Asia/Jakarta').day).toBe('23')
  })

  it('membuat inisial tanpa gelar', () => {
    expect(initials('Dra. Siti Rahmawati')).toBe('SR')
    expect(initials('Budi Santoso, S.Pd.')).toBe('BS')
  })
})

describe('navigasi', () => {
  it('menyaring menu menurut permission', () => {
    const peserta = visibleSections((p) => ['meetings.view_assigned', 'followups.view_own'].includes(p))
    const labels = peserta.flatMap((s) => s.items.map((i) => i.label))
    expect(labels).toContain('Beranda')
    expect(labels).not.toContain('Dashboard')
    expect(labels).not.toContain('Laporan')
  })
})

describe('ics', () => {
  it('meng-escape karakter khusus RFC 5545', async () => {
    const { escapeIcsText } = await import('@/lib/ics')
    expect(escapeIcsText('a;b,c\nd')).toBe(String.raw`a\;b\,c\nd`)
  })
})
