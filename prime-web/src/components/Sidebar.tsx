import type { ComponentType } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import {
  ArrowsClockwiseIcon,
  BellIcon,
  BuildingsIcon,
  ChartPieSliceIcon,
  ClipboardTextIcon,
  GaugeIcon,
  HouseIcon,
  SidebarSimpleIcon,
  UserCircleIcon,
  UsersIcon,
} from '@phosphor-icons/react'
import {
  Sidebar as SidebarRoot,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from '@/components/ui/sidebar'
import { useAuthStore } from '@/store/useAuthStore'

type NavItem = {
  to: string
  label: string
  icon: ComponentType<{ className?: string }>
}

const USER_SECTIONS: NavItem[] = [
  { to: '/dashboard/user', label: 'لوحة التحكم', icon: HouseIcon },
  { to: '/requisitions', label: 'طلباتي', icon: ClipboardTextIcon },
  { to: '/notifications', label: 'الإشعارات', icon: BellIcon },
  { to: '/account', label: 'ملفي الشخصي', icon: UserCircleIcon },
]

const MANAGER_SECTIONS: NavItem[] = [
  { to: '/dashboard/manager', label: 'لوحة معلومات الفريق', icon: ChartPieSliceIcon },
  { to: '/workflow', label: 'تدفق العمل', icon: ArrowsClockwiseIcon },
  { to: '/requisitions', label: 'طلبات الشراء', icon: ClipboardTextIcon },
  { to: '/clients', label: 'العملاء', icon: BuildingsIcon },
]

const ADMIN_SECTIONS: NavItem[] = [
  { to: '/dashboard/admin', label: 'لوحة معلومات النظام', icon: GaugeIcon },
  { to: '/clients', label: 'العملاء', icon: BuildingsIcon },
  { to: '/users', label: 'المستخدمون', icon: UsersIcon },
]

function isItemActive(pathname: string, to: string) {
  return pathname === to || pathname.startsWith(`${to}/`)
}

function SidebarCollapseButton() {
  const { state, toggleSidebar } = useSidebar()
  const label = state === 'collapsed' ? 'توسيع القائمة' : 'طي القائمة'

  return (
    <SidebarMenuButton aria-label={label} onClick={toggleSidebar} title={label} tooltip={label}>
      <SidebarSimpleIcon mirrored />
      <span>{label}</span>
    </SidebarMenuButton>
  )
}

export function Sidebar() {
  const role = useAuthStore((state) => state.user?.role)
  const { pathname } = useLocation()

  const sections =
    role === 'Admin' ? ADMIN_SECTIONS : role === 'Manager' ? MANAGER_SECTIONS : USER_SECTIONS

  return (
    <div className="print:hidden">
      <SidebarRoot collapsible="icon" side="right">
        <SidebarHeader className="px-3 pb-2 pt-4">
          <div className="flex items-center gap-3 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary">
              <span className="text-base font-bold text-primary-foreground">P</span>
            </div>
            <div className="min-w-0 group-data-[collapsible=icon]:hidden">
              <p className="text-lg font-bold tracking-tight text-primary">Prime</p>
              <p className="mt-0.5 truncate text-xs font-medium text-sidebar-foreground/70">
                نظام إدارة طلبات الشراء
              </p>
            </div>
          </div>
        </SidebarHeader>

        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>التنقل</SidebarGroupLabel>
            <SidebarMenu>
              {sections.map((section) => (
                <SidebarMenuItem key={section.to}>
                  <SidebarMenuButton
                    isActive={isItemActive(pathname, section.to)}
                    render={<NavLink to={section.to} />}
                    tooltip={section.label}
                  >
                    <section.icon />
                    <span>{section.label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter className="border-t border-sidebar-border">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarCollapseButton />
            </SidebarMenuItem>
          </SidebarMenu>
          <p className="px-2 text-center text-xs font-medium text-sidebar-foreground/70 group-data-[collapsible=icon]:hidden">
            Prime v1.0
          </p>
        </SidebarFooter>

        <SidebarRail />
      </SidebarRoot>
    </div>
  )
}
