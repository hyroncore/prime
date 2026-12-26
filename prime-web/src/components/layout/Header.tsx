import { useState } from 'react'
import { SidebarTrigger } from '@/components/ui/sidebar'
import { Breadcrumbs } from './header/Breadcrumbs'
import { NotificationsMenu } from './header/NotificationsMenu'
import { UserMenu } from './header/UserMenu'

type OpenMenu = 'notifications' | 'user' | null

export function Header() {
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null)

  return (
    <header
      dir="rtl"
      className="sticky top-0 z-10 flex h-14 w-full min-w-0 shrink-0 items-center gap-2 border-b bg-background px-4 print:hidden"
    >
      <SidebarTrigger
        aria-label="فتح أو إغلاق القائمة الجانبية"
        title="فتح أو إغلاق القائمة الجانبية"
      />
      <Breadcrumbs />
      <div className="flex shrink-0 items-center gap-1">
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
