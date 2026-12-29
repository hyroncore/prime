import type { ComponentType } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import {
  ArrowsClockwiseIcon,
  BuildingsIcon,
  CaretLeftIcon,
  CaretRightIcon,
  ChartPieSliceIcon,
  ClipboardTextIcon,
  GaugeIcon,
  HouseIcon,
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
import { useAppStore } from '@/store'

type NavItem = {
  to: string
  label: string
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>
}

const USER_SECTIONS: NavItem[] = [
  { to: '/dashboard/user', label: 'لوحة التحكم', icon: HouseIcon },
  { to: '/requisitions', label: 'طلباتي', icon: ClipboardTextIcon },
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

function isItemActive(pathname: string, to: string): boolean {
  if (to === '/requisitions') {
    return pathname === '/requisitions' || pathname.startsWith('/requisitions/')
  }
  return pathname === to || pathname.startsWith(`${to}/`)
}

function SidebarCollapseButton() {
  const { state, toggleSidebar } = useSidebar()
  const collapsed = state === 'collapsed'
  const label = collapsed ? 'توسيع القائمة' : 'طي القائمة'

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton
          aria-label={label}
          onClick={toggleSidebar}
          tooltip={{ children: label, side: 'left' }}
        >
          {collapsed ? (
            <CaretLeftIcon className="size-4" aria-hidden="true" />
          ) : (
            <CaretRightIcon className="size-4" aria-hidden="true" />
          )}
          <span className="group-data-[collapsible=icon]:hidden">{label}</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}

export function Sidebar() {
  const role = useAppStore((s) => s.user?.role)
  const { pathname } = useLocation()

  const sections =
    role === 'Admin' ? ADMIN_SECTIONS : role === 'Manager' ? MANAGER_SECTIONS : USER_SECTIONS

  return (
    <SidebarRoot className="print:hidden" collapsible="icon" side="left">
      <SidebarHeader>
        <div className="flex items-center gap-3 px-1 py-1">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary">
            <span className="text-base font-bold text-primary-foreground">P</span>
          </div>
          <div className="min-w-0 group-data-[collapsible=icon]:hidden">
            <p className="text-lg font-bold tracking-tight text-primary">Prime</p>
            <p className="mt-0.5 truncate text-xs font-medium text-muted-foreground">
              نظام إدارة طلبات الشراء
            </p>
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>التنقل</SidebarGroupLabel>
          <SidebarMenu>
            {sections.map((section) => {
              const Icon = section.icon
              return (
                <SidebarMenuItem key={section.to}>
                  <SidebarMenuButton
                    isActive={isItemActive(pathname, section.to)}
                    aria-current={isItemActive(pathname, section.to) ? 'page' : undefined}
                    render={<NavLink to={section.to} />}
                    tooltip={{ children: section.label, side: 'left' }}
                  >
                    <Icon className="size-4" aria-hidden="true" />
                    <span>{section.label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )
            })}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <SidebarCollapseButton />
        <p className="px-2 text-xs font-medium text-muted-foreground group-data-[collapsible=icon]:hidden">
          Prime v1.0
        </p>
      </SidebarFooter>

      <SidebarRail />
    </SidebarRoot>
  )
}
