import { Link } from 'react-router-dom'
import { BellIcon } from '@phosphor-icons/react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useAppStore } from '@/store/useAppStore'
import { HEADER_TEXT } from './constants'

export function NotificationsMenu() {
  const unreadCount = useAppStore((state) => state.notificationUnread)

  return (
    <Button
      variant="ghost"
      size="icon"
      render={<Link to="/notifications" />}
      aria-label={
        unreadCount > 0
          ? HEADER_TEXT.notificationUnread(unreadCount)
          : HEADER_TEXT.notifications
      }
      title={HEADER_TEXT.notifications}
    >
      <BellIcon aria-hidden="true" />
      {unreadCount > 0 && (
        <Badge
          aria-hidden="true"
          className="absolute -end-1.5 -top-1.5 rounded-full tabular-nums"
        >
          {unreadCount > 99 ? '99+' : unreadCount}
        </Badge>
      )}
    </Button>
  )
}
