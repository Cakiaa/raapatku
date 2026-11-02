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
          'fixed inset-y-0 left-0 z-50 flex w-[264px] flex-col bg-linear-to-b from-ink-900 to-ink-950 text-ink-200 transition-[width,transform] duration-200',
          'lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0',
          mobileOpen ? 'translate-x-0' : '-translate-x-full',
          collapsed && 'lg:w-[76px]',
        )}
        aria-label="Navigasi utama"
      >
        <div className={cn('flex h-16 items-center gap-3 px-5', collapsed && 'lg:justify-center lg:px-0')}>
          <BrandMark className="size-11 shrink-0 drop-shadow-[0_0_1.5px_rgb(255_255_255/0.7)]" />
          <div className={cn('min-w-0', collapsed && 'lg:hidden')}>
            <p className="text-[15px] leading-tight font-bold text-white">RapatKu</p>
            <p className="truncate text-xs text-ink-300">SMAMITA</p>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            className="ml-auto rounded-md p-1.5 text-ink-300 hover:bg-ink-800 hover:text-white lg:hidden"
            aria-label="Tutup menu"
          >
            <X className="size-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 pt-2 pb-4">
          {sections.map((section) => (
            <div key={section.label} className="mb-5">
              <p className={cn('mb-1.5 px-3 text-xs font-medium text-ink-300/80', collapsed && 'lg:sr-only')}>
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

        <div className="hidden border-t border-ink-800 p-3 lg:block">
          <button
            type="button"
            onClick={onToggleCollapsed}
            className={cn(
              'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-ink-300 hover:bg-ink-800 hover:text-white',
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
          'flex cursor-not-allowed items-center gap-3 rounded-lg px-3 py-2 text-sm text-ink-300/55',
          collapsed && 'lg:justify-center lg:px-0',
        )}
        title={`${item.label} tersedia di Tahap ${item.stage}`}
        aria-disabled="true"
      >
        <Icon className="size-[18px] shrink-0" aria-hidden />
        <span className={cn('flex-1 truncate', collapsed && 'lg:sr-only')}>{item.label}</span>
        <span className={cn('text-[11px] text-ink-300/55', collapsed && 'lg:hidden')}>Tahap {item.stage}</span>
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
            ? 'bg-seal-600 text-white shadow-[0_2px_8px_rgb(249_115_22/0.4)]'
            : 'text-ink-200 hover:bg-white/10 hover:text-white',
        )
      }
    >
      <Icon className="size-[18px] shrink-0" aria-hidden />
      <span className={cn('truncate', collapsed && 'lg:sr-only')}>{item.label}</span>
    </NavLink>
  )
}
