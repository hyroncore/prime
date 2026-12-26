import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { useAppStore } from '@/store/useAppStore'
import { Breadcrumbs } from './header/Breadcrumbs'
import { NotificationsMenu } from './header/NotificationsMenu'
import { HEADER_TEXT } from './header/constants'
import { UserMenu } from './header/UserMenu'

type OpenMenu = 'notifications' | 'user' | null

export function Header() {
  const sidebarOpen = useAppStore((state) => state.sidebarOpen)
  const toggleSidebar = useAppStore((state) => state.toggleSidebar)
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null)

  return (
    <header
      dir="rtl"
      className="sticky top-0 z-40 w-full min-w-0 border-b border-border bg-background/95 backdrop-blur print:hidden"
    >
      <div className="mx-auto flex h-(--header-h) w-full max-w-[var(--header-max)] items-center gap-2 px-(--header-px) py-(--header-py) sm:gap-3">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={toggleSidebar}
          aria-label={sidebarOpen ? HEADER_TEXT.sidebarClose : HEADER_TEXT.sidebarOpen}
          aria-expanded={sidebarOpen}
          aria-controls="app-sidebar"
          title={sidebarOpen ? HEADER_TEXT.sidebarClose : HEADER_TEXT.sidebarOpen}
          className="shrink-0 lg:hidden"
        >
          {sidebarOpen ? 'إغلاق' : 'القائمة'}
        </Button>
        <Breadcrumbs />
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <NotificationsMenu
            open={openMenu === 'notifications'}
            onOpenChange={(open) => setOpenMenu(open ? 'notifications' : null)}
          />
          <UserMenu
            open={openMenu === 'user'}
            onOpenChange={(open) => setOpenMenu(open ? 'user' : null)}
          />
        </div>
      </div>
    </header>
  )
}
