import { useEffect, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useToast } from '@/hooks/use-toast'
import { formatRelativeTime } from '@/lib/format'
import type { BackupHistoryResponseDto, SystemHealthDto } from '@/lib/types'
import { api } from '@/lib/api'
import { useAppStore } from '@/store/useAppStore'

const numberFormatter = new Intl.NumberFormat('ar-LY-u-nu-latn')

const HEALTH_STATUS_VARIANTS: Record<string, 'success' | 'warning' | 'error'> = {
  سليم: 'success',
  متدهور: 'warning',
  'غير متاح': 'error',
}

function getTotalRecords(health: SystemHealthDto | null) {
  if (!health) return null
  const { tableCounts } = health
  // Active users are already included in the total user count.
  return (
    tableCounts.users +
    tableCounts.clients +
    tableCounts.plants +
    tableCounts.requisitions +
    tableCounts.auditLogs +
    tableCounts.attachments +
    tableCounts.notifications +
    tableCounts.permissions +
    tableCounts.requisitionSequences +
    tableCounts.rolePermissions +
    tableCounts.userPermissions +
    tableCounts.backupRecords
  )
}

function getLatencyLabel(latencyMs: number) {
  if (latencyMs > 200) return 'استجابة بطيئة'
  if (latencyMs >= 50) return 'استجابة متوسطة'
  return 'استجابة جيدة'
}

function formatBackupDate(date: string) {
  return new Date(date).toLocaleString('ar-LY-u-nu-latn', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatUptime(totalSeconds: number) {
  const days = Math.floor(totalSeconds / 86400)
  const hours = Math.floor((totalSeconds % 86400) / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)

  if (days > 0) return `${days} يوم، ${hours} ساعة`
  if (hours > 0) return `${hours} ساعة، ${minutes} دقيقة`
  return `${minutes} دقيقة`
}

function DashboardMetric({
  label,
  value,
  loading,
  description,
}: {
  label: string
  value: number | null
  loading: boolean
  description: string
}) {
  return (
    <Card className="shadow-none transition-colors hover:border-foreground/20">
      <CardContent className="p-5">
        <dl className="min-w-0">
          <dt className="text-sm font-medium text-muted-foreground">{label}</dt>
          <dd className="mt-2 text-3xl font-semibold tracking-tight tabular-nums">
            {loading && value === null ? (
              <Skeleton className="h-9 w-24 rounded-md" />
            ) : (
              value === null ? '—' : numberFormatter.format(value)
            )}
          </dd>
        </dl>
        <p className="mt-2 text-xs text-muted-foreground">{description}</p>
      </CardContent>
    </Card>
  )
}

function HealthFact({
  label,
  value,
  description,
}: {
  label: string
  value: string
  description?: string
}) {
  return (
    <div className="min-w-0 border-s border-border/70 ps-4">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-1 break-words text-sm font-semibold" dir="auto">
        {value}
        {description && (
          <span className="mt-1 block text-xs font-normal text-muted-foreground">
            {description}
          </span>
        )}
      </dd>
    </div>
  )
}

function ErrorMessage({ children }: { children: string }) {
  return (
    <p role="alert" className="text-sm text-destructive">
      {children}
    </p>
  )
}

export function AdminDashboardPage() {
  const { toast } = useToast()
  const adminStats = useAppStore((state) => state.adminStats)
  const setAdminStats = useAppStore((state) => state.setAdminStats)

  const [statsLoading, setStatsLoading] = useState(!adminStats)
  const [statsError, setStatsError] = useState<string | null>(null)
  const [systemHealth, setSystemHealth] = useState<SystemHealthDto | null>(null)
  const [healthLoading, setHealthLoading] = useState(true)
  const [healthError, setHealthError] = useState<string | null>(null)
  const [backupHistory, setBackupHistory] = useState<BackupHistoryResponseDto>({
    totalCount: 0,
    items: [],
  })
  const [backupHistoryLoading, setBackupHistoryLoading] = useState(true)
  const [backupHistoryError, setBackupHistoryError] = useState<string | null>(null)
  const [exportingBackup, setExportingBackup] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const [liveUptime, setLiveUptime] = useState('')

  useEffect(() => {
    let cancelled = false

    const loadDashboard = async () => {
      try {
        const stats = await api.dashboard.adminStats()
        if (!cancelled) {
          setAdminStats(stats)
          setStatsError(null)
        }
      } catch (error) {
        if (!cancelled) {
          setStatsError(
            error instanceof Error ? error.message : 'تعذر تحميل إحصاءات لوحة التحكم.',
          )
        }
      } finally {
        if (!cancelled) setStatsLoading(false)
      }
    }

    void loadDashboard()
    return () => {
      cancelled = true
    }
  }, [setAdminStats])

  useEffect(() => {
    let cancelled = false

    const loadHealth = async () => {
      try {
        const health = await api.admin.health()
        if (!cancelled) {
          setSystemHealth(health)
          setHealthError(null)
        }
      } catch (error) {
        if (!cancelled) {
          setHealthError(error instanceof Error ? error.message : 'تعذر تحميل حالة النظام.')
        }
      } finally {
        if (!cancelled) setHealthLoading(false)
      }
    }

    void loadHealth()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    const loadBackupHistory = async () => {
      try {
        const history = await api.admin.backupHistory()
        if (!cancelled) {
          setBackupHistory(history)
          setBackupHistoryError(null)
        }
      } catch (error) {
        if (!cancelled) {
          setBackupHistoryError(
            error instanceof Error ? error.message : 'تعذر تحميل سجل النسخ الاحتياطية.',
          )
        }
      } finally {
        if (!cancelled) setBackupHistoryLoading(false)
      }
    }

    void loadBackupHistory()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!systemHealth?.serverStartedAt) return

    const startTime = new Date(systemHealth.serverStartedAt).getTime()
    const updateUptime = () => {
      const seconds = Math.max(0, Math.floor((Date.now() - startTime) / 1000))
      setLiveUptime(formatUptime(seconds))
    }

    updateUptime()
    const intervalId = window.setInterval(updateUptime, 60_000)
    return () => window.clearInterval(intervalId)
  }, [systemHealth?.serverStartedAt])

  const handleExportBackup = async () => {
    setExportingBackup(true)
    setExportError(null)

    try {
      const blob = await api.admin.exportBackup()
      const downloadUrl = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = downloadUrl
      link.download = `prime-backup-${new Date().toISOString().slice(0, 19).replace(/[:.]/g, '-')}.json`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => window.URL.revokeObjectURL(downloadUrl), 1000)

      toast({ title: 'تم تصدير النسخة الاحتياطية بنجاح' })

      const [historyResult, healthResult] = await Promise.allSettled([
        api.admin.backupHistory(),
        api.admin.health(),
      ])
      if (historyResult.status === 'fulfilled') {
        setBackupHistory(historyResult.value)
        setBackupHistoryError(null)
      } else {
        setBackupHistoryError(
          historyResult.reason instanceof Error
            ? historyResult.reason.message
            : 'تعذر تحديث سجل النسخ الاحتياطية.',
        )
      }
      if (healthResult.status === 'fulfilled') {
        setSystemHealth(healthResult.value)
        setHealthError(null)
      } else {
        setHealthError(
          healthResult.reason instanceof Error
            ? healthResult.reason.message
            : 'تعذر تحديث حالة النظام.',
        )
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'تعذر تصدير النسخة الاحتياطية.'
      setExportError(message)
      toast({ title: message, variant: 'destructive' })
    } finally {
      setExportingBackup(false)
    }
  }

  const totalRecords = getTotalRecords(systemHealth)
  const metrics = [
    {
      label: 'المستخدمون',
      value: adminStats?.totalUsers ?? null,
      loading: statsLoading,
      description: 'حسابات مسجلة في النظام',
    },
    {
      label: 'الشركات',
      value: adminStats?.totalClients ?? null,
      loading: statsLoading,
      description: 'الجهات المسجلة',
    },
    {
      label: 'إجمالي السجلات',
      value: totalRecords,
      loading: healthLoading,
      description: 'السجلات المحفوظة في النظام',
    },
  ]
  const lastBackup = systemHealth?.lastBackupAt
    ? formatBackupDate(systemHealth.lastBackupAt)
    : null
  const healthBadgeVariant = systemHealth
    ? HEALTH_STATUS_VARIANTS[systemHealth.status] ?? 'secondary'
    : 'secondary'

  return (
    <main dir="rtl" className="mx-auto w-full max-w-screen-2xl space-y-8">
      <header className="space-y-2 border-b border-border/70 pb-6">
        <p className="text-xs font-semibold text-muted-foreground">إدارة النظام</p>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          لوحة تحكم مدير النظام
        </h1>
        <p className="text-sm text-muted-foreground">
          نظرة عامة على النظام والمستخدمين والنسخ الاحتياطية
        </p>
      </header>

      {statsError && (
        <Card className="border-destructive/30 bg-destructive/5 shadow-none">
          <CardContent className="p-4">
            <ErrorMessage>{statsError}</ErrorMessage>
          </CardContent>
        </Card>
      )}

      <section aria-label="ملخص النظام" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {metrics.map((metric) => (
          <DashboardMetric key={metric.label} {...metric} />
        ))}
      </section>

      <section aria-labelledby="backups-heading">
        <Card className="overflow-hidden shadow-none">
          <CardHeader className="flex flex-col gap-4 border-b border-border/70 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="space-y-1">
              <CardTitle render={<h2 />} id="backups-heading" className="text-base font-semibold">
                النسخ الاحتياطية
              </CardTitle>
              <p className="text-sm text-muted-foreground">
                أنشئ نسخة JSON من بيانات النظام ونزّلها للاحتفاظ بها.
              </p>
            </div>
            <Button
              type="button"
              onClick={() => void handleExportBackup()}
              disabled={exportingBackup}
              aria-busy={exportingBackup}
              className="w-full sm:w-auto sm:min-w-48"
            >
              {exportingBackup ? 'جارٍ إنشاء النسخة...' : 'إنشاء وتنزيل نسخة'}
            </Button>
          </CardHeader>
          <CardContent className="space-y-5 p-5 sm:p-6">
            {exportError && (
              <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                <ErrorMessage>{exportError}</ErrorMessage>
              </div>
            )}

            <dl className="grid gap-4 sm:grid-cols-2">
              <div className="border-s border-border/70 ps-4">
                <dt className="text-xs font-medium text-muted-foreground">
                  آخر نسخة احتياطية
                </dt>
                <dd className="mt-1 text-sm font-semibold">
                  {healthLoading ? (
                    <Skeleton className="h-5 w-36 rounded" />
                  ) : healthError ? (
                    'غير متاح'
                  ) : (
                    lastBackup ?? 'لم يتم إنشاء نسخة بعد'
                  )}
                </dd>
              </div>
              <div className="border-s border-border/70 ps-4">
                <dt className="text-xs font-medium text-muted-foreground">
                  إجمالي النسخ
                </dt>
                <dd className="mt-1 text-sm font-semibold tabular-nums">
                  {backupHistoryLoading ? (
                    <Skeleton className="h-5 w-12 rounded" />
                  ) : backupHistoryError ? (
                    'غير متاح'
                  ) : (
                    numberFormatter.format(backupHistory.totalCount)
                  )}
                </dd>
              </div>
            </dl>

            <div className="space-y-3">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold">سجل النسخ</h3>
                <p className="text-xs text-muted-foreground">
                  أحدث النسخ الاحتياطية التي تم إنشاؤها.
                </p>
              </div>
              {backupHistoryError ? (
                <ErrorMessage>{backupHistoryError}</ErrorMessage>
              ) : backupHistoryLoading ? (
                <div className="space-y-3" aria-label="جارٍ تحميل سجل النسخ الاحتياطية">
                  <Skeleton className="h-10 w-full rounded-lg" />
                  <Skeleton className="h-10 w-full rounded-lg" />
                </div>
              ) : backupHistory.items.length > 0 ? (
                <div className="overflow-x-auto rounded-lg border border-border">
                  <Table className="min-w-[600px]">
                    <TableCaption className="sr-only">
                      سجل النسخ الاحتياطية وتاريخ الإنشاء والوصف وحجم الملف
                    </TableCaption>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead scope="col">تاريخ الإنشاء</TableHead>
                        <TableHead scope="col">التفاصيل</TableHead>
                        <TableHead scope="col" className="text-end">حجم الملف</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {backupHistory.items.map((backup) => (
                        <TableRow key={backup.id}>
                          <TableCell className="whitespace-nowrap text-sm">
                            {formatBackupDate(backup.createdAt)}
                          </TableCell>
                          <TableCell className="min-w-[18rem] break-words text-sm" dir="auto">
                            {backup.notes}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-end text-sm tabular-nums" dir="ltr">
                            {backup.fileSize
                              ? `${(backup.fileSize / 1024).toFixed(1)} KB`
                              : '—'}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-border px-4 py-6 text-center">
                  <p className="text-sm font-medium">لا توجد نسخ احتياطية مسجلة بعد.</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    استخدم زر إنشاء نسخة لحفظ أول نسخة من بيانات النظام.
                  </p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </section>

      <section aria-labelledby="system-health-heading">
        <Card className="overflow-hidden shadow-none">
          <CardHeader className="flex flex-col gap-4 border-b border-border/70 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="space-y-1">
              <CardTitle render={<h2 />} id="system-health-heading" className="text-base font-semibold">
                حالة النظام
              </CardTitle>
              <p className="text-sm text-muted-foreground">
                حالة الاتصال وأداء الخدمات الأساسية
              </p>
            </div>
            {systemHealth ? (
              <Badge
                variant={healthBadgeVariant}
                className="w-fit rounded-full px-3"
              >
                {systemHealth.status}
              </Badge>
            ) : healthLoading ? (
              <Skeleton className="h-6 w-20 rounded-full" />
            ) : null}
          </CardHeader>
          <CardContent className="space-y-5 p-5 sm:p-6">
            {healthError && <ErrorMessage>{healthError}</ErrorMessage>}
            {healthLoading && !systemHealth ? (
              <div
                className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4"
                aria-label="جارٍ تحميل حالة النظام"
              >
                {Array.from({ length: 4 }).map((_, index) => (
                  <div key={index} className="space-y-2">
                    <Skeleton className="h-3 w-24 rounded" />
                    <Skeleton className="h-4 w-32 rounded" />
                  </div>
                ))}
              </div>
            ) : systemHealth ? (
              <>
                <dl className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
                  <HealthFact
                    label="قاعدة البيانات"
                    value="Neon PostgreSQL"
                  />
                  <HealthFact
                    label="زمن استجابة قاعدة البيانات"
                    value={`${numberFormatter.format(systemHealth.databaseLatencyMs)} مللي ثانية`}
                    description={getLatencyLabel(systemHealth.databaseLatencyMs)}
                  />
                  <HealthFact
                    label="مدة تشغيل الخادم"
                    value={liveUptime || systemHealth.serverUptime}
                  />
                  <HealthFact
                    label="بيئة التشغيل"
                    value={systemHealth.environment}
                  />
                </dl>
                {systemHealth.databaseError && (
                  <p
                    role="alert"
                    className="border-t border-border pt-4 text-sm text-destructive"
                  >
                    {systemHealth.databaseError}
                  </p>
                )}
              </>
            ) : (
              !healthError &&
              !healthLoading && (
                <div className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
                  لا تتوفر بيانات حالة النظام.
                </div>
              )
            )}
          </CardContent>
        </Card>
      </section>

      <div className="grid gap-5 xl:grid-cols-2">
        <section aria-labelledby="users-heading" className="min-w-0">
          <Card className="h-full overflow-hidden shadow-none">
            <CardHeader className="border-b border-border/70 px-5 py-5 sm:px-6">
              <div className="space-y-1">
                <CardTitle render={<h2 />} id="users-heading" className="text-base font-semibold">
                  أحدث المستخدمين
                </CardTitle>
                <p className="text-sm text-muted-foreground">
                  حالة الحساب ووقت آخر تسجيل دخول
                </p>
              </div>
            </CardHeader>
            {statsLoading && !adminStats ? (
              <CardContent className="space-y-3 p-5 sm:p-6">
                {Array.from({ length: 3 }).map((_, index) => (
                  <Skeleton key={index} className="h-12 w-full rounded-lg" />
                ))}
              </CardContent>
            ) : adminStats?.recentUsers.length ? (
              <div className="overflow-x-auto" aria-label="جدول أحدث المستخدمين">
                <Table className="min-w-[480px]">
                  <TableCaption className="sr-only">
                    المستخدمون وحالة الحساب ووقت آخر تسجيل دخول
                  </TableCaption>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead scope="col">المستخدم</TableHead>
                      <TableHead scope="col" className="text-center">الحالة</TableHead>
                      <TableHead scope="col" className="text-center">آخر دخول</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {adminStats.recentUsers.map((user) => (
                      <TableRow key={user.id}>
                        <TableCell>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold">
                              {user.displayName || user.username}
                            </p>
                            <p className="mt-0.5 truncate text-xs text-muted-foreground" dir="ltr">
                              @{user.username}
                            </p>
                          </div>
                        </TableCell>
                        <TableCell className="text-center">
                          <Badge
                            variant={user.isActive ? 'success' : 'secondary'}
                            className="rounded-full"
                          >
                            {user.isActive ? 'نشط' : 'معطل'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-center text-xs text-muted-foreground">
                          {user.lastLoginAt
                            ? formatRelativeTime(user.lastLoginAt)
                            : 'لم يسجل دخول بعد'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <CardContent className="flex min-h-32 items-center justify-center p-5 text-center sm:p-6">
                <p className="text-sm text-muted-foreground">
                  {statsError ? 'تعذر تحميل بيانات المستخدمين.' : 'لا يوجد مستخدمون لعرضهم.'}
                </p>
              </CardContent>
            )}
          </Card>
        </section>

        <section aria-labelledby="clients-heading" className="min-w-0">
          <Card className="h-full overflow-hidden shadow-none">
            <CardHeader className="border-b border-border/70 px-5 py-5 sm:px-6">
              <div className="space-y-1">
                <CardTitle render={<h2 />} id="clients-heading" className="text-base font-semibold">
                  أكثر الشركات طلباً
                </CardTitle>
                <p className="text-sm text-muted-foreground">
                  الشركات مرتبة حسب عدد الطلبات
                </p>
              </div>
            </CardHeader>
            {statsLoading && !adminStats ? (
              <CardContent className="space-y-3 p-5 sm:p-6">
                {Array.from({ length: 3 }).map((_, index) => (
                  <Skeleton key={index} className="h-12 w-full rounded-lg" />
                ))}
              </CardContent>
            ) : adminStats?.topClients.length ? (
              <div className="overflow-x-auto" aria-label="جدول الشركات الأكثر طلباً">
                <Table className="min-w-[320px]">
                  <TableCaption className="sr-only">
                    الشركات وعدد الطلبات المسجلة
                  </TableCaption>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead scope="col">الشركة</TableHead>
                      <TableHead scope="col" className="text-center">الطلبات</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {adminStats.topClients.map((client) => (
                      <TableRow key={client.id}>
                        <TableCell className="text-sm font-semibold">{client.name}</TableCell>
                        <TableCell className="text-center text-sm font-semibold tabular-nums">
                          {numberFormatter.format(client.totalRequisitions)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <CardContent className="flex min-h-32 items-center justify-center p-5 text-center sm:p-6">
                <p className="text-sm text-muted-foreground">
                  {statsError ? 'تعذر تحميل بيانات الشركات.' : 'لا توجد بيانات شركات لعرضها.'}
                </p>
              </CardContent>
            )}
          </Card>
        </section>
      </div>
    </main>
  )
}
