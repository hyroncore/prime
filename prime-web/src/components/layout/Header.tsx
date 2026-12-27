import { useState } from 'react'
import { SidebarTrigger } from '@/components/ui/sidebar'
import { Breadcrumbs } from './header/Breadcrumbs'
import { NotificationsMenu } from './header/NotificationsMenu'
import { UserMenu } from './header/UserMenu'

export function Header() {
  const [userMenuOpen, setUserMenuOpen] = useState(false)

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
        <NotificationsMenu />
        <UserMenu open={userMenuOpen} onOpenChange={setUserMenuOpen} />
      </div>
    </header>
  )
}
