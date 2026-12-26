import { NavLink } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { useAuthStore } from '@/store/useAuthStore'
import { HEADER_TEXT } from '@/components/layout/header/constants'

const USER_SECTIONS = [
  { to: '/dashboard/user', label: 'لوحة التحكم' },
  { to: '/requisitions', label: 'طلباتي' },
  { to: '/notifications', label: 'الإشعارات' },
  { to: '/account', label: 'ملفي الشخصي' },
]

const MANAGER_SECTIONS = [
  { to: '/dashboard/manager', label: 'لوحة معلومات الفريق' },
  { to: '/workflow', label: 'تدفق العمل' },
  { to: '/requisitions', label: 'طلبات الشراء' },
  { to: '/clients', label: 'العملاء' },
]

const ADMIN_SECTIONS = [
  { to: '/dashboard/admin', label: 'لوحة معلومات النظام' },
  { to: '/clients', label: 'العملاء' },
  { to: '/users', label: 'المستخدمون' },
]

export function Sidebar() {
  const role = useAuthStore((state) => state.user?.role)
  const sidebarOpen = useAppStore((state) => state.sidebarOpen)
  const setSidebarOpen = useAppStore((state) => state.setSidebarOpen)

  const sections =
    role === 'Admin' ? ADMIN_SECTIONS : role === 'Manager' ? MANAGER_SECTIONS : USER_SECTIONS
  const closeOnMobile = () => setSidebarOpen(false)
  const sidebarClassName = sidebarOpen
    ? 'sidebar-drawer fixed inset-y-0 start-0 z-50 flex h-screen w-(--sidebar-drawer-w)'
    : 'hidden lg:sticky lg:top-0 lg:z-auto lg:flex lg:h-screen lg:w-(--sidebar-w)'

  return (
    <>
      {sidebarOpen && (
        <button
          type="button"
          aria-label={HEADER_TEXT.sidebarClose}
          title={HEADER_TEXT.sidebarClose}
          onClick={closeOnMobile}
          className="fixed inset-0 z-40 bg-background/80 lg:hidden"
        />
      )}
      <aside
        id="app-sidebar"
        dir="rtl"
        className={cn(
          sidebarClassName,
          'shrink-0 flex-col border-e border-border bg-background print:hidden lg:sticky'
        )}
      >
        <div className="flex h-(--sidebar-brand-h) items-center gap-3 px-4">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary">
            <span className="text-base font-bold text-primary-foreground">P</span>
          </div>
          <div className="min-w-0">
            <p className="text-lg font-bold tracking-tight text-primary">Prime</p>
            <p className="mt-0.5 truncate text-xs font-medium text-muted-foreground">
              نظام إدارة طلبات الشراء
            </p>
          </div>
        </div>

        <nav className="flex-1 space-y-0.5 px-3 py-4">
          {sections.map((section) => (
            <NavLink
              key={section.to}
              to={section.to}
              onClick={closeOnMobile}
              className={({ isActive }) =>
                cn(
                  'flex min-h-(--sidebar-link-h) items-center gap-2.5 rounded-lg px-3 py-1.5 text-[length:var(--text-control-sm)] font-semibold transition-colors [&_svg]:size-4',
                  isActive
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'
                )
              }
            >
              {section.label}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-border p-4">
          <p className="text-center text-xs font-medium text-muted-foreground">Prime v1.0</p>
        </div>
      </aside>
    </>
  )
}
