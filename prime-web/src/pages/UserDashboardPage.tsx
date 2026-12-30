import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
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
import { useAppStore } from '@/store'

const numberFormatter = new Intl.NumberFormat('ar-LY-u-nu-latn')

function filterUrl(filters: Record<string, string>) {
  const query = new URLSearchParams(filters)
  return `/requisitions?${query.toString()}`
}

interface DashboardSectionErrors {
  stats: string | null
  requests: string | null
  activities: string | null
}

function isAbortError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError'
}

function nextActionForRequest(
  requisition: RequisitionDto,
  actionRequired: UrgentRequisitionDto | undefined,
) {
  if (actionRequired?.nextAction) return actionRequired.nextAction
  if (requisition.requestStatus === 'Archived') return 'اكتمل الطلب وتمت أرشفته'
  if (requisition.requestStatus === 'Cancelled') return 'تم إلغاء الطلب'
  if (requisition.workflowStatus === 'Supplied') return 'بانتظار الأرشفة التلقائية'
  if (requisition.requestStatus === 'Completed') return 'اكتمل الطلب'
  switch (requisition.workflowStatus) {
    case 'Draft':
      return 'أكمل بيانات الطلب وأرسله للمراجعة'
    case 'InReview':
      return 'بانتظار قرار المدير'
    case 'InProgress':
      return 'تابع تجهيز المستندات المطلوبة'
    case 'SentToClient':
      return 'بانتظار رد العميل'
    case 'ApprovedByClient':
      return 'بدء التوريد'
    case 'UnderSupply':
      return 'تأكيد التوريد'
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
  const user = useAppStore((state) => state.user)
  const userStats = useAppStore((state) => state.userStats)
  const setUserStats = useAppStore((state) => state.setUserStats)
  const [activities, setActivities] = useState<UserRecentActivityDto[]>([])
  const [recentRequests, setRecentRequests] = useState<RequisitionDto[]>([])
  const [canCreateRequest, setCanCreateRequest] = useState(false)
  const [permissionError, setPermissionError] = useState<string | null>(null)
  const [loadingStats, setLoadingStats] = useState(!userStats)
  const [loadingRequests, setLoadingRequests] = useState(true)
  const [loadingActivities, setLoadingActivities] = useState(true)
  const [sectionErrors, setSectionErrors] = useState<DashboardSectionErrors>({
    stats: null,
    requests: null,
    activities: null,
  })
  const [error, setError] = useState<string | null>(null)
  const requestSequence = useRef(0)
  const loading = loadingStats || loadingRequests || loadingActivities

  const loadDashboard = useCallback(async (signal?: AbortSignal) => {
    const sequence = ++requestSequence.current
    setLoadingStats(true)
    setLoadingRequests(true)
    setLoadingActivities(true)
    setError(null)
    setSectionErrors({ stats: null, requests: null, activities: null })
    try {
      const [statsResult, activityResult, requestsResult] = await Promise.allSettled([
        api.dashboard.userStats(signal),
        api.dashboard.userActivity(8, signal),
        api.requisitions.list(
          { page: 1, pageSize: 5, sortBy: 'updatedAt', sortDirection: 'desc' },
          signal,
        ),
      ])
      if (sequence !== requestSequence.current || signal?.aborted) return

      if (statsResult.status === 'fulfilled') {
        setUserStats(statsResult.value)
      }
      if (activityResult.status === 'fulfilled') {
        setActivities(activityResult.value)
      }
      if (requestsResult.status === 'fulfilled') {
        setRecentRequests(requestsResult.value.items)
      }

      const allFailed =
        statsResult.status === 'rejected' &&
        activityResult.status === 'rejected' &&
        requestsResult.status === 'rejected'
      if (allFailed) {
        const reason = statsResult.reason
        setError(reason instanceof Error ? reason.message : 'تعذر تحميل بيانات لوحة التحكم')
        setSectionErrors({ stats: null, requests: null, activities: null })
      } else {
        setSectionErrors({
          stats: statsResult.status === 'rejected' ? 'تعذر تحميل ملخص العمل.' : null,
          requests: requestsResult.status === 'rejected' ? 'تعذر تحميل ملخص طلباتي.' : null,
          activities: activityResult.status === 'rejected' ? 'تعذر تحميل آخر النشاطات.' : null,
        })
      }
    } catch (loadError) {
      if (sequence === requestSequence.current && !isAbortError(loadError)) {
        setError(loadError instanceof Error ? loadError.message : 'تعذر تحميل بيانات لوحة التحكم')
      }
    } finally {
      if (sequence === requestSequence.current) {
        setLoadingStats(false)
        setLoadingRequests(false)
        setLoadingActivities(false)
      }
    }
  }, [setUserStats])

  useEffect(() => {
    const controller = new AbortController()
    void loadDashboard(controller.signal)
    return () => {
      requestSequence.current += 1
      controller.abort()
    }
  }, [loadDashboard])

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    api.permissions.myPermissions(controller.signal)
      .then((permissions) => {
        if (active) setCanCreateRequest(permissions.includes('req:create'))
      })
      .catch((permissionLoadError: unknown) => {
        if (!active || isAbortError(permissionLoadError)) return
        setPermissionError(
          permissionLoadError instanceof Error
            ? permissionLoadError.message
            : 'تعذر التحقق من صلاحية إنشاء الطلبات',
        )
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [])

  if (loading && !userStats) return <DashboardSkeleton />
  if (!userStats && error) {
    return (
      <div dir="rtl" className="mx-auto w-full max-w-screen-xl space-y-5">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight">لوحة التحكم</h1>
          <p className="mt-1 text-sm text-muted-foreground">ملخص المهام والطلبات المسندة إليك</p>
        </header>
        {permissionError && (
          <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
            {permissionError}
          </p>
        )}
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

  const actionRequired = userStats?.actionRequired ?? []
  const actionById = new Map(actionRequired.map((request) => [request.id, request]))
  const overdueThrough = new Date()
  overdueThrough.setDate(overdueThrough.getDate() - 1)
  const metrics: {
    title: string
    value: number
    hint: string
    filters: Record<string, string>
    attention?: boolean
  }[] = userStats
    ? [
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
    : []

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

      {sectionErrors.stats && (
        <p role="alert" className="text-xs text-muted-foreground">
          {sectionErrors.stats}
        </p>
      )}

      {userStats && (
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
                  <span className="block text-sm font-medium text-muted-foreground">{metric.title}</span>
                  <p className={`text-3xl font-semibold tabular-nums ${metric.attention ? 'text-destructive' : ''}`}>
                    {numberFormatter.format(metric.value)}
                  </p>
                  <p className="mt-auto text-xs text-muted-foreground">{metric.hint}</p>
                </CardContent>
              </Card>
            </button>
          ))}
        </section>
      )}

      {userStats && (
        <section aria-labelledby="employee-actions-title">
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
              <div>
                <h2 id="employee-actions-title" className="font-heading text-base font-semibold leading-none">ما يتطلب إجراءك</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  تظهر هنا الطلبات التي تحتاج إلى عمل منك، ولا تشمل ما ينتظر العميل أو المدير.
                </p>
              </div>
              <Button type="button" variant="outline" onClick={() => navigate(filterUrl({ actionRequired: 'true' }))} className="min-h-10">
                عرض الكل
              </Button>
            </CardHeader>
            <CardContent className="border-t pt-2">
              {actionRequired.length === 0 ? (
                <p className="py-9 text-center text-sm text-muted-foreground">لا توجد طلبات تتطلب إجراءً منك حالياً.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {actionRequired.slice(0, 6).map((request) => {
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
      )}

      <section aria-labelledby="my-requests-overview-title">
        <Card className="overflow-hidden">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="my-requests-overview-title" className="font-heading text-base font-semibold leading-none">ملخص طلباتي</h2>
              <p className="mt-1 text-sm text-muted-foreground">الأحدث تحديثاً من بين طلباتك</p>
            </div>
            <Button type="button" variant="ghost" size="sm" onClick={() => navigate('/requisitions')}>
              جميع الطلبات
            </Button>
          </CardHeader>
          {sectionErrors.requests && (
            <p role="alert" className="border-t px-6 py-3 text-xs text-muted-foreground">
              {sectionErrors.requests}
            </p>
          )}
          {loadingRequests && recentRequests.length === 0 ? (
            <CardContent className="border-t py-8" aria-busy="true">
              <Skeleton className="mx-auto h-5 w-40 rounded-md" />
            </CardContent>
          ) : recentRequests.length === 0 ? (
            sectionErrors.requests ? null : (
              <CardContent className="border-t py-8 text-center text-sm text-muted-foreground">
                لا توجد طلبات لعرضها.
              </CardContent>
            )
          ) : (
            <div className="border-t">
              <Table className="min-w-[700px]" aria-labelledby="my-requests-overview-title">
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
              <h2 id="recent-activity-title" className="font-heading text-base font-semibold leading-none">آخر النشاطات</h2>
            </CardHeader>
            <CardContent className="border-t pt-2">
              {sectionErrors.activities && (
                <p role="alert" className="py-3 text-xs text-muted-foreground">
                  {sectionErrors.activities}
                </p>
              )}
              {loadingActivities && activities.length === 0 ? (
                <div className="space-y-3 py-4" aria-busy="true">
                  <Skeleton className="h-12 w-full rounded-md" />
                  <Skeleton className="h-12 w-full rounded-md" />
                </div>
              ) : activities.length === 0 ? (
                sectionErrors.activities ? null : (
                  <p className="py-8 text-center text-sm text-muted-foreground">لا توجد نشاطات حديثة.</p>
                )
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
      </div>
    </div>
  )
}
