import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDateTime } from '@/lib/format'
import { api } from '@/lib/api'
import type { NotificationDto } from '@/lib/types'
import { useAppStore } from '@/store/useAppStore'

export function NotificationsPage() {
  const navigate = useNavigate()
  const refreshNotifications = useAppStore((state) => state.fetchNotifications)
  const [notifications, setNotifications] = useState<NotificationDto[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadNotifications = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const result = await api.notifications.list()
      setNotifications(result.items)
      setUnreadCount(result.unreadCount)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'تعذر تحميل الإشعارات')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadNotifications()
  }, [loadNotifications])

  const markAllRead = async () => {
    setBusy(true)
    setError(null)
    try {
      await api.notifications.markAllRead()
      const now = new Date().toISOString()
      setNotifications((current) =>
        current.map((notification) => notification.readAt
          ? notification
          : { ...notification, readAt: now }),
      )
      setUnreadCount(0)
      void refreshNotifications()
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'تعذر تحديث الإشعارات')
    } finally {
      setBusy(false)
    }
  }

  const openNotification = async (notification: NotificationDto) => {
    if (!notification.readAt) {
      setBusy(true)
      setError(null)
      try {
        await api.notifications.markRead(notification.id)
        const now = new Date().toISOString()
        setNotifications((current) => current.map((item) =>
          item.id === notification.id ? { ...item, readAt: now } : item,
        ))
        setUnreadCount((count) => Math.max(0, count - 1))
        void refreshNotifications()
      } catch (actionError) {
        setError(actionError instanceof Error ? actionError.message : 'تعذر تحديث الإشعار')
        setBusy(false)
        return
      }
      setBusy(false)
    }

    if (notification.requisitionId != null) {
      navigate(`/requisitions/${notification.requisitionId}`)
    }
  }

  return (
    <div dir="rtl" className="mx-auto w-full max-w-screen-xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">الإشعارات</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            تحديثات الطلبات والمهام المرتبطة بحسابك
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => void markAllRead()}
          disabled={busy || unreadCount === 0}
          className="min-h-11"
        >
          تحديد الكل كمقروء
        </Button>
      </header>

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4">
          <p className="text-sm text-destructive">{error}</p>
          <Button type="button" variant="outline" onClick={() => void loadNotifications()} disabled={loading}>
            إعادة المحاولة
          </Button>
        </div>
      )}

      <Card>
        <CardHeader className="border-b pb-4">
          <CardTitle className="text-base">
            آخر التحديثات
            <span className="ms-2 text-sm font-normal text-muted-foreground">
              {unreadCount > 0 ? `${unreadCount} غير مقروء` : 'كلها مقروءة'}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loading && notifications.length === 0 ? (
            <div className="space-y-3 p-5" aria-busy="true">
              {Array.from({ length: 5 }, (_, index) => (
                <Skeleton key={index} className="h-16 w-full rounded-lg" />
              ))}
            </div>
          ) : notifications.length === 0 ? (
            <p className="px-5 py-12 text-center text-sm text-muted-foreground">
              لا توجد إشعارات حالياً.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {notifications.map((notification) => {
                const unread = notification.readAt === null
                return (
                  <li key={notification.id}>
                    <button
                      type="button"
                      onClick={() => void openNotification(notification)}
                      disabled={busy}
                      className={`flex min-h-20 w-full items-start gap-3 px-5 py-4 text-start transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-60 ${unread ? 'bg-primary/[0.03]' : ''}`}
                    >
                      <span className="mt-1 flex size-4 shrink-0 items-center justify-center">
                        {unread && <span aria-hidden="true" className="size-2 rounded-full bg-primary" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="text-sm font-semibold">{notification.title}</span>
                          {notification.identifier && (
                            <span dir="ltr" className="font-mono text-xs text-primary">
                              {notification.identifier}
                            </span>
                          )}
                        </span>
                        {notification.message && (
                          <span className="mt-1 block whitespace-pre-wrap text-sm text-muted-foreground">
                            {notification.message}
                          </span>
                        )}
                        <time dateTime={notification.createdAt} className="mt-2 block text-xs text-muted-foreground">
                          {formatDateTime(notification.createdAt)}
                        </time>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
