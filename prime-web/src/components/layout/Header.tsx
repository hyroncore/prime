import { useState } from 'react'
import { SidebarTrigger, useSidebar } from '@/components/ui/sidebar'
import { Breadcrumbs } from './header/Breadcrumbs'
import { NotificationsMenu } from './header/NotificationsMenu'
import { HEADER_TEXT } from './header/constants'
import { UserMenu } from './header/UserMenu'

type OpenMenu = 'notifications' | 'user' | null

export function Header() {
  const { state } = useSidebar()
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null)
  const triggerLabel = state === 'collapsed' ? HEADER_TEXT.sidebarOpen : HEADER_TEXT.sidebarClose

  return (
    <header
      dir="rtl"
      className="sticky top-0 z-40 flex min-h-14 w-full min-w-0 items-center gap-2 border-b border-border bg-background/95 px-3 py-2 backdrop-blur print:hidden sm:min-h-16 sm:gap-3 sm:px-5"
    >
      <SidebarTrigger
        aria-label={triggerLabel}
        title={triggerLabel}
        className="shrink-0"
      />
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
    </header>
  )
}
