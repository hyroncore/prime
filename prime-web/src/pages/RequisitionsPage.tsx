import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  CaretDownIcon,
  CaretUpDownIcon,
  CaretUpIcon,
  ClipboardTextIcon,
  DotsThreeIcon,
  PlusIcon,
} from '@phosphor-icons/react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Label } from '@/components/ui/label'
import { useToast } from '@/hooks/use-toast'
import { StatusBadge } from '@/components/StatusBadge'
import { api } from '@/lib/api'
import {
  formatDateShort,
  formatIdentifier,
  getListStatusLabel,
  LIST_STATUS_OPTIONS,
  OFFER_MODE_LABELS,
  requisitionsPageLabel,
  STATUS_OPTIONS,
} from '@/lib/format'
import { useAppStore } from '@/store'
import type { RequisitionDto } from '@/lib/types'

type SortKey =
  | 'identifier'
  | 'clientName'
  | 'requestStatus'
  | 'listStatus'
  | 'assignedEmployee'
  | 'title'
  | 'createdAt'

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: 'identifier', label: 'رقم الطلب' },
  { key: 'clientName', label: 'العميل' },
  { key: 'requestStatus', label: 'حالة الطلب' },
  { key: 'listStatus', label: 'حالة العرض' },
  { key: 'assignedEmployee', label: 'الموظف المسؤول' },
]

const EMPLOYEE_COLUMNS: { key: SortKey; label: string }[] = [
  { key: 'identifier', label: 'رقم الطلب' },
  { key: 'clientName', label: 'العميل' },
  { key: 'title', label: 'الموضوع' },
  { key: 'requestStatus', label: 'حالة الطلب' },
  { key: 'listStatus', label: 'حالة العرض' },
  { key: 'createdAt', label: 'تاريخ الإنشاء' },
]

const OFFER_MODE_OPTIONS = Object.entries(OFFER_MODE_LABELS).map(([value, label]) => ({
  value,
  label,
}))

const PAGE_SIZE = 10
const numberFormatter = new Intl.NumberFormat('ar-LY-u-nu-latn')

function getEmployeeAction(row: RequisitionDto): { label: string; href: string } {
  if (row.requestStatus !== 'Active') {
    return { label: 'عرض سجل الطلب', href: `/requisitions/${row.id}` }
  }
  switch (row.listStatus) {
    case 'WaitingForEmployee':
      return { label: 'متابعة إعداد الطلب', href: `/requisitions/${row.id}` }
    case 'WaitingForClient':
      return { label: 'تسجيل رد العميل', href: `/requisitions/${row.id}` }
    case 'ReadyToSend':
      return { label: 'إرسال العرض إلى العميل', href: `/requisitions/${row.id}` }
    case 'InManagerReview':
    case 'NeedsFinancialReview':
      return { label: 'متابعة المراجعة', href: `/requisitions/${row.id}` }
    default:
      return { label: 'إدارة المستندات والإجراء', href: `/requisitions/${row.id}` }
  }
}

export function RequisitionsPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const requisitions = useAppStore((s) => s.requisitions)
  const requisitionTotal = useAppStore((s) => s.requisitionTotal)
  const storedPage = useAppStore((s) => s.requisitionPage)
  const requisitionSort = useAppStore((s) => s.requisitionSort)
  const loading = useAppStore((s) => s.loading)
  const error = useAppStore((s) => s.error)
  const fetchRequisitions = useAppStore((s) => s.fetchRequisitions)
  const setRequisitionSort = useAppStore((s) => s.setRequisitionSort)
  const filters = useAppStore((s) => s.filters)
  const setFilter = useAppStore((s) => s.setFilter)
  const resetFilters = useAppStore((s) => s.resetFilters)
  const openDrawer = useAppStore((s) => s.openDrawer)
  const deleteRequisition = useAppStore((s) => s.deleteRequisition)
  const kpiStats = useAppStore((s) => s.kpiStats)
  const role = useAppStore((s) => s.user?.role)
  const currentUserId = useAppStore((s) => s.user?.id)
  const isEmployee = role === 'User'
  const columns = isEmployee ? EMPLOYEE_COLUMNS : COLUMNS

  const [page, setPage] = useState(1)
  const [optionsError, setOptionsError] = useState<string | null>(null)
  const [canCreateRequest, setCanCreateRequest] = useState(false)
  const [canEditRequest, setCanEditRequest] = useState(false)
  const [canDeleteRequest, setCanDeleteRequest] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<RequisitionDto | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const { toast } = useToast()

  const successToast = (title: string) =>
    toast({
      title,
      className:
        'border-green-200 bg-green-50 text-green-800 dark:border-green-900 dark:bg-green-950/60 dark:text-green-300',
    })

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await deleteRequisition(deleteTarget.id)
      setDeleteTarget(null)
      successToast('تم حذف الطلب بنجاح')
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : 'حدث خطأ أثناء الحذف')
    } finally {
      setDeleting(false)
    }
  }

  const createdIdentifier = (location.state as { createdIdentifier?: string } | null)?.createdIdentifier

  useEffect(() => {
    const params = new URLSearchParams(location.search)
    if (!location.search) {
      void fetchRequisitions(1)
      return
    }

    const patch: Parameters<typeof setFilter>[0] = {
      search: '',
      clientId: null,
      sectorCode: null,
      status: null,
      listStatus: null,
      offerMode: null,
      dueFrom: null,
      dueTo: null,
      createdFrom: null,
      createdTo: null,
      actionRequired: false,
    }
    if (params.has('search')) patch.search = params.get('search') ?? ''
    if (params.has('status')) patch.status = params.get('status') || null
    if (params.has('listStatus')) patch.listStatus = params.get('listStatus') || null
    if (params.has('offerMode')) patch.offerMode = params.get('offerMode') || null
    if (params.has('actionRequired')) patch.actionRequired = params.get('actionRequired') === 'true'
    setFilter(patch)
  }, [fetchRequisitions, location.search, setFilter])

  useEffect(() => {
    let active = true
    api.permissions.myPermissions()
      .then((permissions) => {
        if (!active) return
        setCanCreateRequest(permissions.includes('req:create'))
        setCanEditRequest(permissions.includes('req:edit'))
        setCanDeleteRequest(permissions.includes('req:delete'))
      })
      .catch((permissionLoadError: unknown) => {
        if (active) {
          setOptionsError(
            permissionLoadError instanceof Error
              ? permissionLoadError.message
              : 'تعذر التحقق من صلاحيات الطلبات.',
          )
        }
      })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!createdIdentifier) return
    successToast(`تم إنشاء الطلب ${formatIdentifier(createdIdentifier)} بنجاح`)
    navigate(location.pathname, { replace: true, state: null })
  }, [createdIdentifier, location.pathname, navigate])

  const totalPages = Math.max(1, Math.ceil(requisitionTotal / PAGE_SIZE))
  const pageRows = requisitions
  const statusList = useMemo(
    () => (filters.status ? filters.status.split(',').filter(Boolean) : []),
    [filters.status]
  )
  const listStatusList = useMemo(
    () => (filters.listStatus ? filters.listStatus.split(',').filter(Boolean) : []),
    [filters.listStatus],
  )
  const offerModeList = useMemo(
    () => (filters.offerMode ? filters.offerMode.split(',').filter(Boolean) : []),
    [filters.offerMode],
  )
  const statusLabel =
    statusList.length === 0
      ? 'الكل'
      : statusList.length === 1
        ? STATUS_OPTIONS.find((status) => status.value === statusList[0])?.label ?? 'مخصص'
        : 'مخصص'
  const listStatusLabel =
    listStatusList.length === 0
      ? 'كل الحالات'
      : listStatusList.length === 1
        ? LIST_STATUS_OPTIONS.find((status) => status.value === listStatusList[0])?.label ?? 'مخصص'
        : 'مخصص'
  const offerModeLabel =
    offerModeList.length === 0
      ? 'كل الأنواع'
      : offerModeList.length === 1
        ? OFFER_MODE_OPTIONS.find((mode) => mode.value === offerModeList[0])?.label ?? 'مخصص'
        : 'مخصص'
  const activeFilterCount = [
    filters.search !== '',
    filters.status !== null,
    filters.listStatus !== null,
    filters.offerMode !== null,
    filters.actionRequired,
  ].filter(Boolean).length
  const hasActiveFilters = activeFilterCount > 0

  const clearAllFilters = () => {
    resetFilters()
    if (location.search) navigate('/requisitions', { replace: true })
  }

  useEffect(() => {
    setPage(1)
  }, [filters])

  useEffect(() => {
    setPage(storedPage)
  }, [storedPage])

  useEffect(() => {
    if (page > totalPages) void fetchRequisitions(totalPages)
  }, [fetchRequisitions, page, totalPages])

  const toggleStatus = (value: string) => {
    const next = statusList.includes(value)
      ? statusList.filter((status) => status !== value)
      : [...statusList, value]
    setFilter({ status: next.length ? next.join(',') : null })
  }

  const toggleListStatus = (value: string) => {
    const next = listStatusList.includes(value)
      ? listStatusList.filter((status) => status !== value)
      : [...listStatusList, value]
    setFilter({ listStatus: next.length ? next.join(',') : null })
  }

  const toggleOfferMode = (value: string) => {
    const next = offerModeList.includes(value)
      ? offerModeList.filter((mode) => mode !== value)
      : [...offerModeList, value]
    setFilter({ offerMode: next.length ? next.join(',') : null })
  }

  const handleSort = (key: SortKey) => {
    const current = requisitionSort
    const next = current?.key === key
      ? current.direction === 'asc'
        ? { key, direction: 'desc' as const }
        : null
      : { key, direction: 'asc' as const }
    setRequisitionSort(next)
    void fetchRequisitions(1)
  }

  const goToPage = (nextPage: number) => {
    const safePage = Math.min(Math.max(nextPage, 1), totalPages)
    setPage(safePage)
    void fetchRequisitions(safePage)
  }

  const sort = requisitionSort

  const currentRangeStart = requisitionTotal === 0 ? 0 : (page - 1) * PAGE_SIZE + 1
  const currentRangeEnd = Math.min(page * PAGE_SIZE, requisitionTotal)

  const stats = [
    { title: 'إجمالي الطلبات', value: kpiStats?.totalCount, subtitle: 'ضمن النتائج الحالية' },
    { title: 'الطلبات المفتوحة', value: kpiStats?.openCount, subtitle: 'قيد المراجعة أو المعالجة' },
    { title: 'الطلبات المتأخرة', value: kpiStats?.overdueCount, subtitle: 'مرّ تاريخ استحقاقها' },
  ]
  const canCreateNewRequest = canCreateRequest
  const pageTitle = requisitionsPageLabel(role)

  const renderIdentifier = (row: RequisitionDto) => (
    <div className="flex min-w-0 flex-col gap-0.5">
      <button
        type="button"
        onClick={() => openDrawer(row.id)}
        className="inline-flex min-h-11 w-fit items-center whitespace-nowrap rounded-sm text-start font-mono font-bold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:min-h-0"
      >
        <span dir="ltr">{formatIdentifier(row.identifier)}</span>
      </button>
      {row.externalRef && (
        <span
          dir="ltr"
          title={row.externalRef}
          className="max-w-40 truncate text-start font-mono text-xs text-muted-foreground"
        >
          {row.externalRef}
        </span>
      )}
    </div>
  )

  const renderWorkflowStage = (status: RequisitionDto['listStatus']) => (
    <Badge variant="secondary" className="font-normal">
      {getListStatusLabel(status)}
    </Badge>
  )

  const renderRowActions = (
    row: RequisitionDto,
    size: 'icon-sm' | 'icon-xl' = 'icon-sm',
  ) => {
    const employeeAction = isEmployee ? getEmployeeAction(row) : null
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size={size}
            aria-label={`إجراءات الطلب ${formatIdentifier(row.identifier)}`}
            title="إجراءات"
            className="shrink-0"
          >
            <DotsThreeIcon aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {isEmployee && employeeAction && (
            <DropdownMenuItem onSelect={() => navigate(employeeAction.href)}>
              {employeeAction.label}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => navigate(`/requisitions/${row.id}`)}>
            عرض التفاصيل
          </DropdownMenuItem>
          {canEditRequest &&
            (row.createdById === currentUserId ||
              (role === 'Manager' && row.responsibleManagerId === currentUserId)) &&
            row.requestStatus === 'Active' && (
            <DropdownMenuItem onSelect={() => navigate(`/requisitions/${row.id}/edit`)}>
              تعديل
            </DropdownMenuItem>
          )}
          {isEmployee && row.requestStatus === 'Active' && (
            <DropdownMenuItem onSelect={() => navigate(`/requisitions/${row.id}`)}>
              المرفقات وسجل النشاط
            </DropdownMenuItem>
          )}
          {canDeleteRequest &&
            (row.createdById === currentUserId ||
              (role === 'Manager' && row.responsibleManagerId === currentUserId)) &&
            row.requestStatus === 'Active' && row.listStatus === 'WaitingForEmployee' &&
            !row.offerMode && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => {
                  setDeleteTarget(row)
                  setDeleteError(null)
                }}
              >
                حذف
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    )
  }

  return (
    <div dir="rtl" className="flex w-full flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{pageTitle}</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {isEmployee
              ? 'ابحث عن طلباتك المسندة إليك وتابع حالتها والإجراء التالي.'
              : 'متابعة طلبات الشراء وتحديث حالاتها'}
          </p>
        </div>
        {canCreateNewRequest && (
          <Button
            type="button"
            onClick={() => navigate('/requisitions/new')}
            className="w-full sm:w-auto"
          >
            <PlusIcon aria-hidden="true" />
            طلب شراء جديد
          </Button>
        )}
      </header>

      {!isEmployee && (
        <section aria-label="ملخص الطلبات">
          <Card className="grid overflow-hidden sm:grid-cols-3">
            {stats.map((stat) => (
              <div
                key={stat.title}
                className="border-b border-border/70 p-4 last:border-b-0 sm:border-b-0 sm:border-s sm:p-5 sm:first:border-s-0"
              >
                <h2 className="text-sm font-medium text-muted-foreground">{stat.title}</h2>
                <div className="mt-2">
                  {loading && stat.value == null ? (
                    <Skeleton className="h-9 w-24 rounded-md" />
                  ) : stat.value == null ? (
                    <p className="text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl" aria-label="غير متاح">
                      —
                    </p>
                  ) : (
                    <p className="text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">
                      {numberFormatter.format(stat.value)}
                    </p>
                  )}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{stat.subtitle}</p>
              </div>
            ))}
          </Card>
        </section>
      )}

      {error && (
        <Card className="border-destructive/30 bg-destructive/5">
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <p role="alert" className="text-sm text-destructive">{error}</p>
            <Button type="button" variant="outline" onClick={() => void fetchRequisitions()}>
              إعادة المحاولة
            </Button>
          </CardContent>
        </Card>
      )}

      {optionsError && (
        <Card className="border-destructive/30 bg-destructive/5">
          <CardContent className="p-4">
            <p role="alert" className="text-sm text-destructive">{optionsError}</p>
          </CardContent>
        </Card>
      )}

      <Card className="overflow-hidden">
        <CardContent
          id="requisition-filters-panel"
          className="grid gap-4 bg-muted/20 p-4 sm:grid-cols-3 sm:px-5"
        >
          <div className="flex min-w-0 flex-col gap-2 sm:col-span-2">
            <Label htmlFor="requisition-search">البحث</Label>
            <Input
              id="requisition-search"
              placeholder="الرقم أو المرجع أو الموضوع أو العميل أو الجهة"
              value={filters.search}
              onChange={(event) => setFilter({ search: event.target.value })}
              className="pointer-coarse:[&_input]:h-11"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-2">
            <Label id="requisition-status-label">حالة الطلب</Label>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  aria-labelledby="requisition-status-label"
                  className="w-full justify-between font-normal"
                >
                  <span className="min-w-0 truncate">{statusLabel}</span>
                  <CaretDownIcon aria-hidden="true" className="text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-56">
                {STATUS_OPTIONS.map((option) => (
                  <DropdownMenuCheckboxItem
                    key={option.value}
                    checked={statusList.includes(option.value)}
                    onCheckedChange={() => toggleStatus(option.value)}
                  >
                    {option.label}
                  </DropdownMenuCheckboxItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setFilter({ status: null })}>
                  إظهار كل الحالات
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <div className="flex min-w-0 flex-col gap-2">
            <Label id="requisition-list-status-label">حالة العرض</Label>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  aria-labelledby="requisition-list-status-label"
                  className="w-full justify-between font-normal"
                >
                  <span className="min-w-0 truncate">{listStatusLabel}</span>
                  <CaretDownIcon aria-hidden="true" className="text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-56">
                {LIST_STATUS_OPTIONS.map((option) => (
                  <DropdownMenuCheckboxItem
                    key={option.value}
                    checked={listStatusList.includes(option.value)}
                    onCheckedChange={() => toggleListStatus(option.value)}
                  >
                    {option.label}
                  </DropdownMenuCheckboxItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setFilter({ listStatus: null })}>
                  إظهار كل الحالات
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <div className="flex min-w-0 flex-col gap-2">
            <Label id="requisition-offer-mode-label">نوع العرض</Label>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  aria-labelledby="requisition-offer-mode-label"
                  className="w-full justify-between font-normal"
                >
                  <span className="min-w-0 truncate">{offerModeLabel}</span>
                  <CaretDownIcon aria-hidden="true" className="text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-56">
                {OFFER_MODE_OPTIONS.map((option) => (
                  <DropdownMenuCheckboxItem
                    key={option.value}
                    checked={offerModeList.includes(option.value)}
                    onCheckedChange={() => toggleOfferMode(option.value)}
                  >
                    {option.label}
                  </DropdownMenuCheckboxItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setFilter({ offerMode: null })}>
                  إظهار كل الأنواع
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {hasActiveFilters && (
            <div className="flex flex-wrap items-center gap-2 sm:col-span-3">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={clearAllFilters}
                className="text-muted-foreground"
              >
                مسح عوامل التصفية
              </Button>
            </div>
          )}
        </CardContent>

        {loading && requisitions.length === 0 ? (
          <div
            className="border-t border-border/70"
            aria-busy="true"
            aria-label="جارٍ تحميل الطلبات"
          >
            {Array.from({ length: 5 }).map((_, index) => (
              <div
                key={index}
                className="flex items-center gap-4 border-b border-border/70 px-4 py-3 last:border-b-0 sm:px-5"
              >
                <Skeleton className="h-4 w-24 rounded" />
                <Skeleton className="hidden h-4 w-32 rounded sm:block" />
                <Skeleton className="h-5 w-16 rounded-full" />
                <Skeleton className="ms-auto size-8 rounded-md" />
              </div>
            ))}
          </div>
        ) : error && requisitions.length === 0 ? (
          <p className="border-t border-border/70 px-5 py-10 text-center text-sm text-muted-foreground">
            تعذر عرض الطلبات حتى اكتمال التحميل.
          </p>
        ) : requisitions.length === 0 ? (
          <Empty className="border-t border-border/70">
            <EmptyMedia variant="icon">
              <ClipboardTextIcon aria-hidden="true" />
            </EmptyMedia>
            <EmptyHeader>
              <EmptyTitle>
                {hasActiveFilters ? 'لا توجد نتائج مطابقة' : 'لا توجد طلبات شراء بعد'}
              </EmptyTitle>
              <EmptyDescription>
                {hasActiveFilters
                  ? 'جرّب تعديل عوامل التصفية أو مسحها لعرض الطلبات المتاحة.'
                  : 'أنشئ أول طلب شراء لبدء متابعة عروض الأسعار وحالاتها.'}
              </EmptyDescription>
            </EmptyHeader>
            {hasActiveFilters ? (
              <EmptyContent>
                <Button type="button" variant="outline" onClick={clearAllFilters}>
                  مسح عوامل التصفية
                </Button>
              </EmptyContent>
            ) : canCreateNewRequest ? (
              <EmptyContent>
                <Button type="button" onClick={() => navigate('/requisitions/new')}>
                  <PlusIcon aria-hidden="true" />
                  طلب شراء جديد
                </Button>
              </EmptyContent>
            ) : (
              <EmptyDescription>لا توجد طلبات متاحة حالياً.</EmptyDescription>
            )}
          </Empty>
        ) : (
          <>
            <div className="hidden border-t border-border/70 lg:block">
              <Table>
                <caption className="sr-only">
                  قائمة طلبات الشراء — {numberFormatter.format(requisitionTotal)} طلب، صفحة {page} من {totalPages}
                </caption>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead scope="col" className="w-12 text-center">#</TableHead>
                    {columns.map((column) => (
                      <TableHead
                        key={column.key}
                        scope="col"
                        className={isEmployee && column.key === 'createdAt' ? 'text-end' : undefined}
                        aria-sort={
                          sort?.key === column.key
                            ? sort.direction === 'asc'
                              ? 'ascending'
                              : 'descending'
                            : 'none'
                        }
                      >
                        <button
                          type="button"
                          onClick={() => handleSort(column.key)}
                          className={`inline-flex items-center gap-1.5 rounded-sm text-start font-medium transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                            sort?.key === column.key ? 'text-foreground' : 'text-muted-foreground'
                          }`}
                        >
                          {column.label}
                          {sort?.key === column.key ? (
                            sort.direction === 'asc' ? (
                              <CaretUpIcon aria-hidden="true" className="size-3.5" />
                            ) : (
                              <CaretDownIcon aria-hidden="true" className="size-3.5" />
                            )
                          ) : (
                            <CaretUpDownIcon aria-hidden="true" className="size-3.5 opacity-50" />
                          )}
                        </button>
                      </TableHead>
                    ))}
                    <TableHead scope="col" className="w-20 text-center">الإجراءات</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pageRows.map((row, index) => (
                    <TableRow key={row.id}>
                      <TableCell className="text-center text-xs tabular-nums text-muted-foreground">
                        {numberFormatter.format((page - 1) * PAGE_SIZE + index + 1)}
                      </TableCell>
                      <TableCell>
                        {renderIdentifier(row)}
                      </TableCell>
                      <TableCell className="max-w-64">
                        <div className="flex min-w-0 flex-col">
                          <p className="truncate font-medium leading-5" title={row.clientName}>
                            {row.clientName}
                          </p>
                          <p
                            className="truncate text-xs leading-5 text-muted-foreground"
                            title={row.clientCompanyName}
                          >
                            {row.clientCompanyName}
                          </p>
                        </div>
                      </TableCell>
                      {isEmployee ? (
                        <>
                          <TableCell className="max-w-64 whitespace-normal">
                            <p className="line-clamp-2 break-words leading-5" title={row.title}>{row.title}</p>
                          </TableCell>
                          <TableCell><StatusBadge status={row.requestStatus} /></TableCell>
                          <TableCell>{renderWorkflowStage(row.listStatus)}</TableCell>
                          <TableCell className="whitespace-nowrap text-end tabular-nums">
                            {formatDateShort(row.createdAt)}
                          </TableCell>
                        </>
                      ) : (
                        <>
                          <TableCell><StatusBadge status={row.requestStatus} /></TableCell>
                          <TableCell>{renderWorkflowStage(row.listStatus)}</TableCell>
                          <TableCell className="max-w-48 truncate" title={row.assignedEmployeeName ?? undefined}>
                            {row.assignedEmployeeName ?? '—'}
                          </TableCell>
                        </>
                      )}
                      <TableCell className="text-center">
                        {renderRowActions(row)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <ul className="divide-y divide-border/70 border-t border-border/70 lg:hidden">
              {pageRows.map((row, index) => (
                <li key={row.id} className="min-w-0 space-y-3 p-4">
                  <div className="flex min-w-0 items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-1 items-start gap-2">
                      <span className="shrink-0 text-xs tabular-nums leading-5 text-muted-foreground">
                        #{numberFormatter.format((page - 1) * PAGE_SIZE + index + 1)}
                      </span>
                      {renderIdentifier(row)}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <StatusBadge status={row.requestStatus} />
                      {renderRowActions(row, 'icon-xl')}
                    </div>
                  </div>
                  <div className="min-w-0 space-y-1">
                    {isEmployee && (
                      <p className="line-clamp-2 break-words text-sm font-medium leading-5 text-foreground">
                        {row.title}
                      </p>
                    )}
                    <div className="min-w-0 space-y-0.5">
                      <p
                        className="truncate text-xs font-medium leading-5 text-foreground"
                        title={row.clientName}
                      >
                        {row.clientName}
                      </p>
                      <p
                        className="truncate text-xs leading-5 text-muted-foreground"
                        title={row.clientCompanyName}
                      >
                        {row.clientCompanyName}
                      </p>
                    </div>
                  </div>
                  <dl className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
                    <div className="flex items-center gap-1.5">
                      <dt className="text-muted-foreground">حالة العرض</dt>
                      <dd>{renderWorkflowStage(row.listStatus)}</dd>
                    </div>
                    {isEmployee ? (
                      <div className="flex items-center gap-1.5">
                        <dt className="text-muted-foreground">تاريخ الإنشاء</dt>
                        <dd className="whitespace-nowrap tabular-nums">{formatDateShort(row.createdAt)}</dd>
                      </div>
                    ) : (
                      <div className="flex min-w-0 items-center gap-1.5">
                        <dt className="shrink-0 text-muted-foreground">الموظف المسؤول</dt>
                        <dd className="min-w-0 truncate">{row.assignedEmployeeName ?? '—'}</dd>
                      </div>
                    )}
                  </dl>
                </li>
              ))}
            </ul>

            <div className="flex flex-col gap-3 border-t border-border/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <p className="text-xs tabular-nums text-muted-foreground" aria-live="polite">
                {numberFormatter.format(requisitionTotal)} طلب
                {hasActiveFilters ? ' مطابق لعوامل التصفية' : ''}
                {totalPages > 1 && (
                  <>
                    {' · '}
                    عرض {numberFormatter.format(currentRangeStart)}–
                    {numberFormatter.format(currentRangeEnd)}
                  </>
                )}
              </p>
              {totalPages > 1 && (
                <nav aria-label="التنقل بين صفحات الطلبات" className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={page <= 1}
                    onClick={() => goToPage(page - 1)}
                  >
                    السابق
                  </Button>
                  <span aria-live="polite" className="min-w-24 text-center text-xs tabular-nums text-muted-foreground">
                    صفحة {page} من {totalPages}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={page >= totalPages}
                    onClick={() => goToPage(page + 1)}
                  >
                    التالي
                  </Button>
                </nav>
              )}
            </div>
          </>
        )}
      </Card>

      <AlertDialog
        open={deleteTarget != null}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteTarget(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>تأكيد حذف الطلب</AlertDialogTitle>
            <AlertDialogDescription>
              هل أنت متأكد من حذف الطلب{' '}
              <span className="font-semibold text-foreground" dir="ltr">
                {deleteTarget ? formatIdentifier(deleteTarget.identifier) : ''}
              </span>؟
              سيتم حذف جميع سجلاته نهائياً.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError && (
            <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
              {deleteError}
            </p>
          )}
          <AlertDialogFooter>
            <Button type="button" variant="destructive" disabled={deleting} onClick={handleDelete}>
              {deleting ? 'جارٍ الحذف...' : 'حذف الطلب'}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
            >
              إلغاء
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
