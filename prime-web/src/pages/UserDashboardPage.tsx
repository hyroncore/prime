import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { formatDateShort, formatRelativeTime, getUrgencyMeta, toDateKey, WORKFLOW_STATUS_META, AUDIT_ACTION_META } from '@/lib/format'
import { api } from '@/lib/api'
import type { RequisitionDto, UserRecentActivityDto, UrgentRequisitionDto } from '@/lib/types'
import { useAppStore } from '@/store/useAppStore'
import { useAuthStore } from '@/store/useAuthStore'

const numberFormatter = new Intl.NumberFormat('ar-LY-u-nu-latn')

function filterUrl(filters: Record<string, string>) {
  const query = new URLSearchParams(filters)
  return `/requisitions?${query.toString()}`
}

function nextActionForRequest(
  requisition: RequisitionDto,
  actionRequired: UrgentRequisitionDto | undefined,
) {
  if (actionRequired?.nextAction) return actionRequired.nextAction
  if (requisition.requestStatus === 'Completed' || requisition.workflowStatus === 'Archived') {
    return 'اكتمل الطلب وتمت أرشفته'
  }
  if (requisition.requestStatus === 'Cancelled') return 'تم إلغاء الطلب'
  switch (requisition.workflowStatus) {
    case 'Draft':
      return 'أكمل بيانات الطلب وأرسله للمراجعة'
    case 'InReview':
      return 'بانتظار قرار المدير'
    case 'InProgress':
      return 'تابع تجهيز المستندات المطلوبة'
    case 'SentToClient':
      return 'بانتظار رد العميل'
  }
}

function DashboardSkeleton() {
  return (
    <div dir="rtl" className="mx-auto w-full max-w-screen-2xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-8 w-52 rounded-lg" />
          <Skeleton className="h-4 w-64 rounded-lg" />
        </div>
        <Skeleton className="h-11 w-36 rounded-lg" />
      </header>
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5" aria-busy="true">
        {Array.from({ length: 5 }, (_, index) => (
          <Skeleton key={index} className="h-32 rounded-xl" />
        ))}
      </section>
      <Skeleton className="h-72 rounded-xl" />
      <Skeleton className="h-64 rounded-xl" />
    </div>
  )
}

export function UserDashboardPage() {
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.user)
  const notifications = useAppStore((state) => state.notifications)
  const notificationUnread = useAppStore((state) => state.notificationUnread)
  const fetchNotifications = useAppStore((state) => state.fetchNotifications)
  const markNotificationRead = useAppStore((state) => state.markNotificationRead)
  const userStats = useAppStore((state) => state.userStats)
  const setUserStats = useAppStore((state) => state.setUserStats)
  const [activities, setActivities] = useState<UserRecentActivityDto[]>([])
  const [recentRequests, setRecentRequests] = useState<RequisitionDto[]>([])
  const [canCreateRequest, setCanCreateRequest] = useState(false)
  const [permissionError, setPermissionError] = useState<string | null>(null)
  const [loading, setLoading] = useState(!userStats)
  const [error, setError] = useState<string | null>(null)
  const requestSequence = useRef(0)

  const loadDashboard = useCallback(async () => {
    const sequence = ++requestSequence.current
    setLoading(true)
    setError(null)
    try {
      const [stats, recentActivity, requests] = await Promise.all([
        api.dashboard.userStats(),
        api.dashboard.userActivity(8),
        api.requisitions.list({ page: 1, pageSize: 5, sortBy: 'updatedAt', sortDirection: 'desc' }),
      ])
      if (sequence !== requestSequence.current) return
      setUserStats(stats)
      setActivities(recentActivity)
      setRecentRequests(requests.items)
    } catch (loadError) {
      if (sequence === requestSequence.current) {
        setError(loadError instanceof Error ? loadError.message : 'تعذر تحميل بيانات لوحة التحكم')
      }
    } finally {
      if (sequence === requestSequence.current) setLoading(false)
    }
  }, [setUserStats])

  useEffect(() => {
    void loadDashboard()
    void fetchNotifications()
    return () => {
      requestSequence.current += 1
    }
  }, [loadDashboard, fetchNotifications])

  useEffect(() => {
    let active = true
    api.permissions.myPermissions()
      .then((permissions) => {
        if (active) setCanCreateRequest(permissions.includes('req:create'))
      })
      .catch((permissionLoadError: unknown) => {
        if (active) {
          setPermissionError(
            permissionLoadError instanceof Error
              ? permissionLoadError.message
              : 'تعذر التحقق من صلاحية إنشاء الطلبات',
          )
        }
      })
    return () => {
      active = false
    }
  }, [])

  if (loading && !userStats) return <DashboardSkeleton />
  if (!userStats) {
    return (
      <div dir="rtl" className="mx-auto w-full max-w-screen-xl space-y-5">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight">لوحة التحكم</h1>
          <p className="mt-1 text-sm text-muted-foreground">ملخص المهام والطلبات المسندة إليك</p>
        </header>
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
            <p role="alert" className="text-sm text-destructive">
              {error ?? 'لا تتوفر بيانات لوحة التحكم حالياً.'}
            </p>
            <Button type="button" variant="outline" onClick={() => void loadDashboard()} disabled={loading}>
              {loading ? 'جارٍ التحديث...' : 'إعادة المحاولة'}
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  const actionById = new Map(userStats.actionRequired.map((request) => [request.id, request]))
  const overdueThrough = new Date()
  overdueThrough.setDate(overdueThrough.getDate() - 1)
  const metrics: {
    title: string
    value: number
    hint: string
    filters: Record<string, string>
    attention?: boolean
  }[] = [
    {
      title: 'طلباتي النشطة',
      value: userStats.myActiveRequisitions,
      hint: 'كل الطلبات المفتوحة المسندة إليك',
      filters: { status: 'Active' },
    },
    {
      title: 'بانتظار إجراء مني',
      value: userStats.actionRequired.length,
      hint: 'طلبات تتطلب متابعة أو إكمالاً',
      filters: { actionRequired: 'true' },
    },
    {
      title: 'بانتظار رد العميل',
      value: userStats.awaitingClientResponse,
      hint: 'أُرسلت للعميل ولم يُسجل رده بعد',
      filters: { status: 'Active', workflowStatus: 'SentToClient', clientResponseStatus: 'Pending' },
    },
    {
      title: 'بانتظار مراجعة المدير',
      value: userStats.awaitingReview,
      hint: 'طلبات في بوابة المراجعة',
      filters: { status: 'Active', workflowStatus: 'InReview' },
    },
    {
      title: 'الطلبات المتأخرة',
      value: userStats.overdueCount,
      hint: 'طلبات نشطة تجاوزت تاريخ الاستحقاق',
      filters: { status: 'Active', dueTo: toDateKey(overdueThrough) },
      attention: userStats.overdueCount > 0,
    },
  ]

  const recentNotifications = notifications
    .filter((notification) => notification.readAt === null)
    .slice(0, 4)
  const visibleNotifications = recentNotifications.length > 0
    ? recentNotifications
    : notifications.slice(0, 4)
  const displayName = user?.displayName || user?.username || 'موظفنا'
  const currentDate = new Intl.DateTimeFormat('ar-LY-u-nu-latn', { dateStyle: 'full' }).format(new Date())

  return (
    <div dir="rtl" className="mx-auto w-full max-w-screen-2xl space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium text-muted-foreground">{currentDate}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">مرحباً، {displayName}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            إليك أولوياتك وملخص الطلبات المسندة إليك.
          </p>
        </div>
        {user?.role === 'User' && canCreateRequest && (
          <Button type="button" onClick={() => navigate('/requisitions/new')} className="min-h-11 w-full sm:w-auto">
            إنشاء طلب جديد
          </Button>
        )}
      </header>

      {permissionError && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {permissionError}
        </p>
      )}

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4">
          <p className="text-sm text-destructive">{error}</p>
          <Button type="button" variant="outline" onClick={() => void loadDashboard()} disabled={loading}>
            إعادة المحاولة
          </Button>
        </div>
      )}

      <section aria-label="ملخص العمل" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {metrics.map((metric) => (
          <button
            key={metric.title}
            type="button"
            onClick={() => navigate(filterUrl(metric.filters))}
            className="rounded-xl text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`${metric.title}: ${numberFormatter.format(metric.value)}. عرض الطلبات`}
          >
            <Card className="h-full transition-colors hover:border-primary/40 hover:bg-muted/20">
              <CardContent className="flex h-full flex-col gap-2 p-4">
                <h2 className="text-sm font-medium text-muted-foreground">{metric.title}</h2>
                <p className={`text-3xl font-semibold tabular-nums ${metric.attention ? 'text-destructive' : ''}`}>
                  {numberFormatter.format(metric.value)}
                </p>
                <p className="mt-auto text-xs text-muted-foreground">{metric.hint}</p>
              </CardContent>
            </Card>
          </button>
        ))}
      </section>

      <section aria-labelledby="employee-actions-title">
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
            <div>
              <CardTitle id="employee-actions-title" className="text-base">ما يتطلب إجراءك</CardTitle>
              <p className="mt-1 text-sm text-muted-foreground">
                تظهر هنا الطلبات التي تحتاج إلى عمل منك، ولا تشمل ما ينتظر العميل أو المدير.
              </p>
            </div>
            <Button type="button" variant="outline" onClick={() => navigate(filterUrl({ actionRequired: 'true' }))} className="min-h-10">
              عرض الكل
            </Button>
          </CardHeader>
          <CardContent className="border-t pt-2">
            {userStats.actionRequired.length === 0 ? (
              <p className="py-9 text-center text-sm text-muted-foreground">لا توجد طلبات تتطلب إجراءً منك حالياً.</p>
            ) : (
              <ul className="divide-y divide-border">
                {userStats.actionRequired.slice(0, 6).map((request) => {
                  const urgency = getUrgencyMeta(request.daysLeft)
                  const overdue = request.daysLeft < 0
                  return (
                    <li key={request.id}>
                      <button
                        type="button"
                        onClick={() => navigate(`/requisitions/${request.id}`)}
                        className="grid min-h-20 w-full grid-cols-1 items-center gap-2 rounded-md px-3 py-3 text-start transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:grid-cols-[8rem_minmax(0,1fr)_10rem_8rem]"
                      >
                        <span dir="ltr" className="font-mono text-sm font-semibold text-primary">
                          {request.identifier}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold">{request.clientName}</span>
                          <span className="mt-0.5 block truncate text-xs text-muted-foreground">{request.nextAction}</span>
                        </span>
                        <span className="text-sm text-muted-foreground">
                          {WORKFLOW_STATUS_META[request.status].label}
                        </span>
                        <span className="sm:text-end">
                          <span className={`block text-sm font-medium tabular-nums ${overdue ? 'text-destructive' : ''}`}>
                            {formatDateShort(request.dueDate)}
                          </span>
                          <span className={`block text-xs ${overdue ? 'text-destructive' : 'text-muted-foreground'}`}>
                            {urgency.label}
                          </span>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </section>

      <section aria-labelledby="my-requests-overview-title">
        <Card className="overflow-hidden">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle id="my-requests-overview-title" className="text-base">ملخص طلباتي</CardTitle>
              <p className="mt-1 text-sm text-muted-foreground">الأحدث تحديثاً من بين طلباتك</p>
            </div>
            <Button type="button" variant="ghost" size="sm" onClick={() => navigate('/requisitions')}>
              جميع الطلبات
            </Button>
          </CardHeader>
          {recentRequests.length === 0 ? (
            <CardContent className="border-t py-8 text-center text-sm text-muted-foreground">
              لا توجد طلبات لعرضها.
            </CardContent>
          ) : (
            <div className="border-t">
              <Table className="min-w-[700px]">
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">رقم الطلب</TableHead>
                    <TableHead scope="col">العميل</TableHead>
                    <TableHead scope="col">مرحلة سير العمل</TableHead>
                    <TableHead scope="col">الإجراء التالي</TableHead>
                    <TableHead scope="col">الاستحقاق</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recentRequests.map((request) => (
                    <TableRow key={request.id}>
                      <TableCell>
                        <button type="button" dir="ltr" onClick={() => navigate(`/requisitions/${request.id}`)} className="rounded-sm font-mono font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                          {request.identifier}
                        </button>
                      </TableCell>
                      <TableCell>
                        <span className="block font-medium">{request.clientName}</span>
                        <span className="mt-0.5 block max-w-48 truncate text-xs text-muted-foreground">{request.title}</span>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {WORKFLOW_STATUS_META[request.workflowStatus].label}
                      </TableCell>
                      <TableCell className="max-w-72 whitespace-normal text-muted-foreground">
                        {nextActionForRequest(request, actionById.get(request.id))}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {formatDateShort(request.dueDate)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </Card>
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <section aria-labelledby="recent-activity-title">
          <Card className="h-full">
            <CardHeader>
              <CardTitle id="recent-activity-title" className="text-base">آخر النشاطات</CardTitle>
            </CardHeader>
            <CardContent className="border-t pt-2">
              {activities.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">لا توجد نشاطات حديثة.</p>
              ) : (
                <ol className="divide-y divide-border">
                  {activities.slice(0, 6).map((activity) => {
                    const action = AUDIT_ACTION_META[activity.action]?.label ?? activity.action
                    return (
                      <li key={activity.id}>
                        <button
                          type="button"
                          onClick={() => navigate(`/requisitions/${activity.requisitionId}`)}
                          className="flex min-h-16 w-full items-start justify-between gap-4 rounded-md px-2 py-3 text-start hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <span className="min-w-0">
                            <span className="block text-sm font-medium">{action}</span>
                            <span dir="ltr" className="mt-1 inline-block font-mono text-xs text-primary">{activity.identifier}</span>
                            {activity.actorDisplayName && (
                              <span className="ms-2 text-xs text-muted-foreground">بواسطة {activity.actorDisplayName}</span>
                            )}
                          </span>
                          <time dateTime={activity.createdAt} className="shrink-0 text-xs text-muted-foreground">
                            {formatRelativeTime(activity.createdAt)}
                          </time>
                        </button>
                      </li>
                    )
                  })}
                </ol>
              )}
            </CardContent>
          </Card>
        </section>

        <section aria-labelledby="employee-notifications-title">
          <Card className="h-full">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle id="employee-notifications-title" className="text-base">الإشعارات والتذكيرات</CardTitle>
                <p className="mt-1 text-sm text-muted-foreground">
                  {notificationUnread > 0 ? `${numberFormatter.format(notificationUnread)} إشعار غير مقروء` : 'لا توجد إشعارات غير مقروءة'}
                </p>
              </div>
              <Button type="button" variant="ghost" size="sm" onClick={() => navigate('/notifications')}>
                كل الإشعارات
              </Button>
            </CardHeader>
            <CardContent className="border-t pt-2">
              {visibleNotifications.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">ستظهر هنا التحديثات والتنبيهات الخاصة بطلباتك.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {visibleNotifications.map((notification) => (
                    <li key={notification.id}>
                      <button
                        type="button"
                        onClick={() => {
                          if (notification.readAt === null) void markNotificationRead(notification.id)
                          if (notification.requisitionId != null) {
                            navigate(`/requisitions/${notification.requisitionId}`)
                          }
                        }}
                        className="flex min-h-16 w-full items-start gap-3 px-2 py-3 text-start hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span aria-hidden="true" className={`mt-1.5 size-2 shrink-0 rounded-full ${notification.readAt ? 'bg-muted-foreground/30' : 'bg-primary'}`} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{notification.title}</span>
                          <span className="mt-1 block line-clamp-2 text-xs text-muted-foreground">{notification.message}</span>
                        </span>
                        <time dateTime={notification.createdAt} className="shrink-0 text-xs text-muted-foreground">
                          {formatRelativeTime(notification.createdAt)}
                        </time>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </section>
      </div>
    </div>
  )
}
