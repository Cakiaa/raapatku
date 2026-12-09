import { NavLink } from 'react-router-dom'
import { ChevronsLeft, ChevronsRight, X } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { cn } from '@/lib/utils'
import { COMPLETED_STAGE, visibleSections } from './navigation'
import { BrandMark } from './BrandMark'

export function Sidebar({ collapsed, onToggleCollapsed, mobileOpen, onCloseMobile }) {
  const { hasPermission } = useAuth()
  const sections = visibleSections(hasPermission)

  return (
    <>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 bg-ink-950/50 lg:hidden" onClick={onCloseMobile} aria-hidden />
      )}
      <aside
        id="app-sidebar"
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-[264px] shrink-0 flex-col bg-surface text-text shadow-[0_10px_30px_-18px_rgb(10_40_80/0.5)] transition-[width,transform] duration-200',
          'lg:sticky lg:top-[6.75rem] lg:z-20 lg:max-h-[calc(100dvh-8.5rem)] lg:translate-x-0 lg:rounded-2xl',
          mobileOpen ? 'translate-x-0' : '-translate-x-full',
          collapsed && 'lg:w-[76px]',
        )}
        aria-label="Navigasi utama"
      >
        {/* Kop kecil hanya di laci ponsel; di desktop logo sudah ada di header. */}
        <div className="flex h-16 items-center gap-3 border-b border-line px-5 lg:hidden">
          <BrandMark className="size-10 shrink-0" />
          <div className="min-w-0">
            <p className="text-[15px] leading-tight font-bold text-ink-900">RapatKu</p>
            <p className="truncate text-xs text-muted">SMAMITA</p>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            className="ml-auto rounded-md p-1.5 text-muted hover:bg-paper hover:text-text"
            aria-label="Tutup menu"
          >
            <X className="size-5" />
          </button>
        </div>

        <nav className="min-h-0 flex-1 overflow-y-auto px-3 pt-4 pb-4">
          {sections.map((section) => (
            <div key={section.label} className="mb-5">
              <p className={cn('mb-1.5 border-b border-line px-3 pb-1.5 text-xs font-semibold tracking-wide text-subtle uppercase', collapsed && 'lg:sr-only')}>
                {section.label}
              </p>
              <ul className="space-y-0.5">
                {section.items.map((item) => (
                  <li key={item.to}>
                    <SidebarItem item={item} collapsed={collapsed} onNavigate={onCloseMobile} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <div className="hidden border-t border-line p-3 lg:block">
          <button
            type="button"
            onClick={onToggleCollapsed}
            className={cn(
              'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted hover:bg-paper hover:text-text',
              collapsed && 'justify-center px-0',
            )}
            aria-label={collapsed ? 'Lebarkan sidebar' : 'Ciutkan sidebar'}
            aria-controls="app-sidebar"
            aria-expanded={!collapsed}
          >
            {collapsed ? <ChevronsRight className="size-[18px]" /> : <ChevronsLeft className="size-[18px]" />}
            {!collapsed && <span>Ciutkan</span>}
          </button>
        </div>
      </aside>
    </>
  )
}

function SidebarItem({ item, collapsed, onNavigate }) {
  const Icon = item.icon
  const available = !item.stage || item.stage <= COMPLETED_STAGE

  if (!available) {
    return (
      <span
        className={cn(
          'flex cursor-not-allowed items-center gap-3 rounded-lg px-3 py-2 text-sm text-subtle/70',
          collapsed && 'lg:justify-center lg:px-0',
        )}
        title={`${item.label} tersedia di Tahap ${item.stage}`}
        aria-disabled="true"
      >
        <Icon className="size-[18px] shrink-0" aria-hidden />
        <span className={cn('flex-1 truncate', collapsed && 'lg:sr-only')}>{item.label}</span>
        <span className={cn('text-[11px] text-subtle/70', collapsed && 'lg:hidden')}>Tahap {item.stage}</span>
      </span>
    )
  }

  return (
    <NavLink
      to={item.to}
      onClick={onNavigate}
      title={collapsed ? item.label : undefined}
      className={({ isActive }) =>
        cn(
          'relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
          collapsed && 'lg:justify-center lg:px-0',
          isActive
            ? 'bg-portal-600 text-white shadow-[0_2px_8px_rgb(0_66_139/0.4)]'
            : 'text-text hover:bg-portal-400/10 hover:text-ink-900',
        )
      }
    >
      <Icon className="size-[18px] shrink-0" aria-hidden />
      <span className={cn('truncate', collapsed && 'lg:sr-only')}>{item.label}</span>
    </NavLink>
  )
}
