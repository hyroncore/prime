import { useEffect, useState } from 'react'
import {
  Alert,
  AlertAction,
  AlertDescription,
} from '@/components/ui/alert'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/components/ui/empty'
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
import { api } from '@/lib/api'
import { formatBytes, formatRelativeTime } from '@/lib/format'
import type { BackupHistoryResponseDto, SystemHealthDto } from '@/lib/types'
import { useAppStore } from '@/store'

const numberFormatter = new Intl.NumberFormat('ar-LY-u-nu-latn')
const dateTimeFormatter = new Intl.DateTimeFormat('ar-LY-u-nu-latn', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

function formatTimestamp(iso: string) {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? iso : dateTimeFormatter.format(date)
}

const HEALTH_STATUS_VARIANTS: Record<string, 'success' | 'warning' | 'error'> = {
  سليم: 'success',
  متدهور: 'warning',
  'غير متاح': 'error',
}

type AttentionItem = {
  id: string
  title: string
  description: string
  actionLabel: string
  onAction: () => void
  loading?: boolean
}

function getLatencyLabel(latencyMs: number) {
  if (latencyMs > 200) return 'استجابة بطيئة'
  if (latencyMs >= 50) return 'استجابة متوسطة'
  return 'استجابة جيدة'
}

function getHealthSummary(health: SystemHealthDto) {
  if (health.databaseError || health.status === 'غير متاح') {
    return 'تعذر الاتصال بقاعدة البيانات.'
  }
  if (health.status === 'متدهور') {
    return `قاعدة البيانات بطيئة: ${numberFormatter.format(health.databaseLatencyMs)} مللي ثانية، وحالة النظام متدهورة.`
  }
  if (health.status === 'سليم') {
    return `النظام سليم، وقاعدة البيانات تستجيب خلال ${numberFormatter.format(health.databaseLatencyMs)} مللي ثانية.`
  }
  return `حالة النظام: ${health.status}.`
}

function formatUptime(totalSeconds: number) {
  const days = Math.floor(totalSeconds / 86400)
  const hours = Math.floor((totalSeconds % 86400) / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)

  if (days > 0) {
    return `${numberFormatter.format(days)} يوم، ${numberFormatter.format(hours)} ساعة`
  }
  if (hours > 0) {
    return `${numberFormatter.format(hours)} ساعة، ${numberFormatter.format(minutes)} دقيقة`
  }
  return `${numberFormatter.format(minutes)} دقيقة`
}

function roleLabel(role: string) {
  if (role === 'Admin') return 'مسؤول النظام'
  if (role === 'Manager') return 'مدير'
  if (role === 'User') return 'مستخدم قياسي'
  return role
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
    <div className="min-w-0">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-1 break-words text-sm font-medium text-foreground">
        {value}
        {description && (
          <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
            {description}
          </span>
        )}
      </dd>
    </div>
  )
}

export function AdminDashboardPage() {
  const { toast } = useToast()
  const adminStats = useAppStore((state) => state.adminStats)
  const setAdminStats = useAppStore((state) => state.setAdminStats)

  const [statsLoading, setStatsLoading] = useState(!adminStats)
  const [statsRefreshing, setStatsRefreshing] = useState(false)
  const [statsError, setStatsError] = useState<string | null>(null)

  const [systemHealth, setSystemHealth] = useState<SystemHealthDto | null>(null)
  const [healthLoading, setHealthLoading] = useState(true)
  const [healthRefreshing, setHealthRefreshing] = useState(false)
  const [healthError, setHealthError] = useState<string | null>(null)

  const [backupHistory, setBackupHistory] = useState<BackupHistoryResponseDto>({
    totalCount: 0,
    items: [],
  })
  const [backupHistoryLoading, setBackupHistoryLoading] = useState(true)
  const [backupHistoryRefreshing, setBackupHistoryRefreshing] = useState(false)
  const [backupHistoryError, setBackupHistoryError] = useState<string | null>(null)

  const [confirmExportOpen, setConfirmExportOpen] = useState(false)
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

  const refreshHealth = async () => {
    setHealthRefreshing(true)
    try {
      const health = await api.admin.health()
      setSystemHealth(health)
      setHealthError(null)
    } catch (error) {
      setHealthError(
        error instanceof Error ? error.message : 'تعذر تحديث حالة النظام.',
      )
    } finally {
      setHealthRefreshing(false)
    }
  }

  const refreshBackupHistory = async () => {
    setBackupHistoryRefreshing(true)
    try {
      const history = await api.admin.backupHistory()
      setBackupHistory(history)
      setBackupHistoryError(null)
    } catch (error) {
      setBackupHistoryError(
        error instanceof Error ? error.message : 'تعذر تحديث سجل النسخ الاحتياطية.',
      )
    } finally {
      setBackupHistoryRefreshing(false)
    }
  }

  const refreshStats = async () => {
    setStatsRefreshing(true)
    try {
      const stats = await api.dashboard.adminStats()
      setAdminStats(stats)
      setStatsError(null)
    } catch (error) {
      setStatsError(
        error instanceof Error ? error.message : 'تعذر تحديث بيانات المستخدمين.',
      )
    } finally {
      setStatsRefreshing(false)
    }
  }

  const openExportDialog = () => {
    setExportError(null)
    setConfirmExportOpen(true)
  }

  const closeExportDialog = () => {
    if (exportingBackup) return
    setConfirmExportOpen(false)
    setExportError(null)
  }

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

      setConfirmExportOpen(false)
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

  const healthBadgeVariant = systemHealth
    ? HEALTH_STATUS_VARIANTS[systemHealth.status] ?? 'secondary'
    : 'secondary'
  const databaseAvailable =
    Boolean(systemHealth) &&
    !systemHealth?.databaseError &&
    systemHealth?.status !== 'غير متاح'
  const lastBackup = systemHealth?.lastBackupAt
    ? formatTimestamp(systemHealth.lastBackupAt)
    : null
  const lastBackupValue =
    healthLoading && !systemHealth
      ? null
      : systemHealth
        ? lastBackup ?? 'لم يتم إنشاء نسخة بعد'
        : 'غير متاح'
  const hasNoBackup = Boolean(
    systemHealth &&
      !healthLoading &&
      !backupHistoryLoading &&
      !healthError &&
      !backupHistoryError &&
      (systemHealth.lastBackupAt === null || backupHistory.totalCount === 0),
  )
  const attentionLoading = healthLoading || backupHistoryLoading
  const attentionDataIncomplete = Boolean(healthError || backupHistoryError)

  const attentionItems: AttentionItem[] = []
  if (
    systemHealth &&
    (systemHealth.databaseError ||
      systemHealth.status === 'غير متاح' ||
      systemHealth.status === 'متدهور')
  ) {
    attentionItems.push({
      id: 'database',
      title:
        systemHealth.databaseError || systemHealth.status === 'غير متاح'
          ? 'قاعدة البيانات غير متاحة'
          : 'قاعدة البيانات بطيئة',
      description:
        systemHealth.databaseError ??
        (systemHealth.status === 'متدهور'
          ? `زمن الاستجابة ${numberFormatter.format(systemHealth.databaseLatencyMs)} مللي ثانية.`
          : 'تعذر الاتصال بقاعدة البيانات.'),
      actionLabel: 'إعادة الفحص',
      onAction: () => void refreshHealth(),
      loading: healthRefreshing,
    })
  }
  if (hasNoBackup) {
    attentionItems.push({
      id: 'backup',
      title: 'لا توجد نسخة احتياطية بعد',
      description: 'أنشئ أول نسخة احتياطية واحفظها في مكان آمن.',
      actionLabel: 'إنشاء وتنزيل نسخة',
      onAction: openExportDialog,
    })
  }

  return (
    <main dir="rtl" className="mx-auto w-full max-w-screen-xl space-y-6">
      <header className="space-y-2">
        <h1 className="text-balance text-2xl font-semibold tracking-tight">
          لوحة معلومات النظام
        </h1>
        <p className="text-sm text-muted-foreground">
          نظرة عامة على حالة النظام والمستخدمين والنسخ الاحتياطية
        </p>
      </header>

      <Card className="overflow-hidden">
        <section aria-labelledby="system-health-heading" className="space-y-5 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="system-health-heading" className="text-base font-semibold text-foreground">
              حالة النظام
            </h2>
            {systemHealth ? (
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <Badge variant={healthBadgeVariant}>{systemHealth.status}</Badge>
                <span className="tabular-nums">
                  آخر فحص: {formatTimestamp(systemHealth.checkedAt)}
                </span>
              </div>
            ) : healthLoading ? (
              <div className="flex items-center gap-2">
                <Skeleton className="h-5 w-14" />
                <Skeleton className="h-4 w-32" />
              </div>
            ) : null}
          </div>

          {healthError && systemHealth && (
            <Alert variant="error">
              <AlertDescription>{healthError}</AlertDescription>
              <AlertAction>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void refreshHealth()}
                  loading={healthRefreshing}
                >
                  إعادة المحاولة
                </Button>
              </AlertAction>
            </Alert>
          )}

          {healthLoading && !systemHealth ? (
            <div className="space-y-5" aria-label="جارٍ تحميل حالة النظام…">
              <Skeleton className="h-5 w-full max-w-xl rounded" />
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {Array.from({ length: 4 }).map((_, index) => (
                  <div key={index} className="space-y-2">
                    <Skeleton className="h-3 w-24 rounded" />
                    <Skeleton className="h-4 w-32 rounded" />
                  </div>
                ))}
              </div>
            </div>
          ) : systemHealth ? (
            <>
              <p className="text-base font-medium leading-relaxed text-foreground">
                {getHealthSummary(systemHealth)}
              </p>
              <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <HealthFact
                  label="قاعدة البيانات"
                  value={systemHealth.databaseProvider || '—'}
                />
                <HealthFact
                  label="زمن استجابة قاعدة البيانات"
                  value={
                    databaseAvailable
                      ? `${numberFormatter.format(systemHealth.databaseLatencyMs)} مللي ثانية`
                      : '—'
                  }
                  description={
                    databaseAvailable
                      ? getLatencyLabel(systemHealth.databaseLatencyMs)
                      : undefined
                  }
                />
                <HealthFact
                  label="مدة تشغيل الخادم"
                  value={liveUptime || systemHealth.serverUptime}
                />
                <HealthFact
                  label="بيئة التشغيل"
                  value={systemHealth.environment || '—'}
                />
              </dl>
            </>
          ) : healthError ? (
            <Alert variant="error">
              <AlertDescription>{healthError}</AlertDescription>
              <AlertAction>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void refreshHealth()}
                  loading={healthRefreshing}
                >
                  إعادة المحاولة
                </Button>
              </AlertAction>
            </Alert>
          ) : (
            <Empty className="py-8 md:py-10">
              <EmptyHeader>
                <EmptyTitle>لا تتوفر بيانات حالة النظام</EmptyTitle>
                <EmptyDescription>أعد الفحص لتحميل حالة النظام.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </section>

        <section
          aria-labelledby="attention-heading"
          className="space-y-4 border-t border-border p-5 sm:p-6"
        >
          <h2 id="attention-heading" className="text-base font-semibold text-foreground">
            يحتاج انتباهك
          </h2>

          {attentionLoading ? (
            <div className="space-y-3" aria-label="جارٍ تحميل ما يحتاج انتباهك…">
              <Skeleton className="h-12 w-full rounded-lg" />
              <Skeleton className="h-12 w-full rounded-lg" />
            </div>
          ) : attentionItems.length > 0 ? (
            <ul className="divide-y divide-border">
              {attentionItems.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-medium text-foreground">{item.title}</p>
                    <p className="break-words text-sm text-muted-foreground">
                      {item.description}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={item.onAction}
                    loading={item.loading}
                    className="shrink-0"
                  >
                    {item.actionLabel}
                  </Button>
                </li>
              ))}
            </ul>
          ) : attentionDataIncomplete ? (
            <Alert variant="error">
              <AlertDescription>
                تعذر تحديد ما يحتاج انتباهك لأن بعض البيانات لم تُحمّل.
              </AlertDescription>
              <AlertAction>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void Promise.allSettled([refreshHealth(), refreshBackupHistory()])
                  }}
                  loading={healthRefreshing || backupHistoryRefreshing}
                >
                  إعادة المحاولة
                </Button>
              </AlertAction>
            </Alert>
          ) : (
            <Empty className="py-8 md:py-10">
              <EmptyHeader>
                <EmptyTitle>لا شيء يحتاج انتباهك الآن</EmptyTitle>
                {systemHealth && (
                  <EmptyDescription>
                    آخر فحص: {formatTimestamp(systemHealth.checkedAt)}
                  </EmptyDescription>
                )}
              </EmptyHeader>
            </Empty>
          )}
        </section>

        <section
          aria-labelledby="backups-heading"
          className="space-y-5 border-t border-border p-5 sm:p-6"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1">
              <h2 id="backups-heading" className="text-base font-semibold text-foreground">
                النسخ الاحتياطية
              </h2>
              <p className="text-sm text-muted-foreground">
                أنشئ نسخة JSON من بيانات النظام ونزّلها للاحتفاظ بها.
              </p>
            </div>
            <Button
              type="button"
              onClick={openExportDialog}
              aria-haspopup="dialog"
              className="w-full sm:w-auto"
            >
              إنشاء وتنزيل نسخة
            </Button>
          </div>

          <dl className="grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium text-muted-foreground">
                آخر نسخة احتياطية
              </dt>
              <dd className="mt-1 text-sm font-medium tabular-nums text-foreground">
                {lastBackupValue === null ? (
                  <Skeleton className="h-5 w-36 rounded" />
                ) : (
                  lastBackupValue
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">إجمالي النسخ</dt>
              <dd className="mt-1 text-sm font-medium tabular-nums text-foreground">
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
            <h3 className="text-sm font-semibold text-foreground">سجل النسخ</h3>

            {backupHistoryError && (
              <Alert variant="error">
                <AlertDescription>{backupHistoryError}</AlertDescription>
                <AlertAction>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void refreshBackupHistory()}
                    loading={backupHistoryRefreshing}
                  >
                    إعادة المحاولة
                  </Button>
                </AlertAction>
              </Alert>
            )}

            {backupHistoryLoading && backupHistory.items.length === 0 ? (
              <div
                className="space-y-3"
                aria-label="جارٍ تحميل سجل النسخ الاحتياطية…"
              >
                <Skeleton className="h-10 w-full rounded-lg" />
                <Skeleton className="h-10 w-full rounded-lg" />
              </div>
            ) : backupHistory.items.length > 0 ? (
              <div className="overflow-x-auto">
                <Table className="min-w-[600px] [&_td:first-child]:ps-0 [&_td:last-child]:pe-0 [&_th:first-child]:ps-0 [&_th:last-child]:pe-0">
                  <TableCaption className="sr-only">
                    سجل النسخ الاحتياطية وتاريخ الإنشاء والوصف وحجم الملف
                  </TableCaption>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead scope="col">تاريخ الإنشاء</TableHead>
                      <TableHead scope="col">التفاصيل</TableHead>
                      <TableHead scope="col" className="text-end">
                        حجم الملف
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {backupHistory.items.map((backup) => (
                      <TableRow key={backup.id}>
                        <TableCell className="whitespace-nowrap text-sm tabular-nums">
                          <time dateTime={backup.createdAt}>
                            {formatTimestamp(backup.createdAt)}
                          </time>
                        </TableCell>
                        <TableCell className="min-w-[18rem] whitespace-normal break-words text-sm">
                          {backup.notes}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-end text-sm tabular-nums">
                          {backup.fileSize ? formatBytes(backup.fileSize) : '—'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : !backupHistoryError ? (
              <Empty className="py-8 md:py-10">
                <EmptyHeader>
                  <EmptyTitle>لا توجد نسخ احتياطية مسجلة بعد</EmptyTitle>
                  <EmptyDescription>
                    استخدم زر إنشاء نسخة لحفظ أول نسخة من بيانات النظام.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : null}
          </div>
        </section>

        <section
          aria-labelledby="users-heading"
          className="space-y-4 border-t border-border p-5 sm:p-6"
        >
          <div className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-baseline sm:justify-between sm:gap-3">
            <h2 id="users-heading" className="text-base font-semibold text-foreground">
              أحدث المستخدمين
            </h2>
            {adminStats ? (
              <p className="text-sm tabular-nums text-muted-foreground">
                إجمالي المستخدمين: {numberFormatter.format(adminStats.totalUsers)}، نشط{' '}
                {numberFormatter.format(adminStats.activeUsers)}، معطل{' '}
                {numberFormatter.format(adminStats.inactiveUsers)}
              </p>
            ) : statsLoading ? (
              <Skeleton className="h-4 w-56 rounded" />
            ) : null}
          </div>

          {statsError && (
            <Alert variant="error">
              <AlertDescription>{statsError}</AlertDescription>
              <AlertAction>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void refreshStats()}
                  loading={statsRefreshing}
                >
                  إعادة المحاولة
                </Button>
              </AlertAction>
            </Alert>
          )}

          {statsLoading && !adminStats ? (
            <div className="space-y-3" aria-label="جارٍ تحميل أحدث المستخدمين…">
              {Array.from({ length: 3 }).map((_, index) => (
                <Skeleton key={index} className="h-12 w-full rounded-lg" />
              ))}
            </div>
          ) : adminStats?.recentUsers.length ? (
            <div className="overflow-x-auto">
              <Table className="min-w-[560px] [&_td:first-child]:ps-0 [&_td:last-child]:pe-0 [&_th:first-child]:ps-0 [&_th:last-child]:pe-0">
                <TableCaption className="sr-only">
                  المستخدمون والدور وحالة الحساب ووقت آخر تسجيل دخول
                </TableCaption>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead scope="col">المستخدم</TableHead>
                    <TableHead scope="col">الدور</TableHead>
                    <TableHead scope="col">الحالة</TableHead>
                    <TableHead scope="col">آخر دخول</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {adminStats.recentUsers.map((user) => (
                    <TableRow key={user.id}>
                      <TableCell>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-foreground">
                            {user.displayName || user.username}
                          </p>
                          <p
                            className="mt-0.5 truncate text-xs text-muted-foreground"
                            dir="ltr"
                            translate="no"
                          >
                            @{user.username}
                          </p>
                        </div>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {roleLabel(user.role)}
                      </TableCell>
                      <TableCell>
                        <Badge variant={user.isActive ? 'success' : 'secondary'}>
                          {user.isActive ? 'نشط' : 'معطل'}
                        </Badge>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                        {user.lastLoginAt
                          ? formatRelativeTime(user.lastLoginAt)
                          : 'لم يسجل دخول بعد'}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : !statsError ? (
            <Empty className="py-8 md:py-10">
              <EmptyHeader>
                <EmptyTitle>لا يوجد مستخدمون بعد</EmptyTitle>
                <EmptyDescription>
                  سيظهر أحدث المستخدمين هنا بعد إنشاء الحسابات.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : null}
        </section>
      </Card>

      <AlertDialog
        open={confirmExportOpen}
        onOpenChange={(open) => {
          if (!open) closeExportDialog()
        }}
      >
        <AlertDialogContent dir="rtl" className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>تأكيد إنشاء النسخة الاحتياطية</AlertDialogTitle>
            <AlertDialogDescription>
              سيتم إنشاء ملف JSON وتنزيله يحتوي على بيانات النظام، بما في ذلك بيانات
              المستخدمين والعملاء والطلبات. الملف يحتوي على بيانات حساسة؛ احفظه في مكان
              آمن ولا تشاركه.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {exportError && (
            <div className="px-6 pb-4">
              <Alert variant="error">
                <AlertDescription>{exportError}</AlertDescription>
              </Alert>
            </div>
          )}
          <AlertDialogFooter>
            <Button
              type="button"
              onClick={() => void handleExportBackup()}
              loading={exportingBackup}
              disabled={exportingBackup}
            >
              إنشاء وتنزيل النسخة
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={closeExportDialog}
              disabled={exportingBackup}
            >
              إلغاء
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  )
}
