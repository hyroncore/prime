import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  CaretDownIcon,
  CaretUpDownIcon,
  CaretUpIcon,
  ClipboardTextIcon,
  DotsThreeIcon,
  PlusIcon,
  SlidersHorizontalIcon,
} from '@phosphor-icons/react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@base-ui/react/input'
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
import { Select } from '@base-ui/react/select'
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
import { formatDateShort, STATUS_OPTIONS, WORKFLOW_STATUS_META } from '@/lib/format'
import { useAppStore } from '@/store/useAppStore'
import { useAuthStore } from '@/store/useAuthStore'
import type { RequisitionDto } from '@/lib/types'

type SortKey =
  | 'identifier'
  | 'clientName'
  | 'requestStatus'
  | 'workflowStatus'
  | 'assignedEmployee'
  | 'title'
  | 'createdAt'

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: 'identifier', label: 'المعرف' },
  { key: 'clientName', label: 'العميل' },
  { key: 'requestStatus', label: 'حالة الطلب' },
  { key: 'workflowStatus', label: 'مرحلة سير العمل' },
  { key: 'assignedEmployee', label: 'الموظف المسؤول' },
]

const EMPLOYEE_COLUMNS: { key: SortKey; label: string }[] = [
  { key: 'identifier', label: 'رقم الطلب' },
  { key: 'clientName', label: 'العميل' },
  { key: 'title', label: 'الموضوع' },
  { key: 'requestStatus', label: 'حالة الطلب' },
  { key: 'workflowStatus', label: 'مرحلة سير العمل' },
  { key: 'createdAt', label: 'تاريخ الإنشاء' },
]

const CLIENT_RESPONSE_FILTER_LABELS: Record<string, string> = {
  Pending: 'بانتظار رد العميل',
  Approved: 'موافقة العميل',
  Rejected: 'رفض العميل',
  ChangesRequested: 'تعديلات مطلوبة من العميل',
}

const PAGE_SIZE = 10
const numberFormatter = new Intl.NumberFormat('ar')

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
  const fetchPlants = useAppStore((s) => s.fetchPlants)
  const setRequisitionSort = useAppStore((s) => s.setRequisitionSort)
  const plants = useAppStore((s) => s.plants)
  const sectors = useAppStore((s) => s.sectors)
  const filters = useAppStore((s) => s.filters)
  const setFilter = useAppStore((s) => s.setFilter)
  const resetFilters = useAppStore((s) => s.resetFilters)
  const openDrawer = useAppStore((s) => s.openDrawer)
  const deleteRequisition = useAppStore((s) => s.deleteRequisition)
  const kpiStats = useAppStore((s) => s.kpiStats)
  const role = useAuthStore((s) => s.user?.role)
  const currentUserId = useAuthStore((s) => s.user?.id)
  const isAdmin = role === 'Admin'
  const canDelete = role === 'Manager'
  const isEmployee = role === 'User'
  const columns = isEmployee ? EMPLOYEE_COLUMNS : COLUMNS

  const [page, setPage] = useState(1)
  const [filtersExpanded, setFiltersExpanded] = useState(false)
  const [optionsError, setOptionsError] = useState<string | null>(null)
  const [canCreateRequest, setCanCreateRequest] = useState(false)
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
      plantId: null,
      sectorCode: null,
      status: null,
      workflowStatus: null,
      dueFrom: null,
      dueTo: null,
      createdFrom: null,
      createdTo: null,
      clientResponseStatus: null,
      actionRequired: false,
    }
    if (params.has('search')) patch.search = params.get('search') ?? ''
    if (params.has('status')) patch.status = params.get('status') || null
    if (params.has('workflowStatus')) patch.workflowStatus = params.get('workflowStatus') || null
    if (params.has('dueFrom')) patch.dueFrom = params.get('dueFrom') || null
    if (params.has('dueTo')) patch.dueTo = params.get('dueTo') || null
    if (params.has('createdFrom')) patch.createdFrom = params.get('createdFrom') || null
    if (params.has('createdTo')) patch.createdTo = params.get('createdTo') || null
    if (params.has('clientResponseStatus')) patch.clientResponseStatus = params.get('clientResponseStatus') || null
    if (params.has('actionRequired')) patch.actionRequired = params.get('actionRequired') === 'true'
    setFilter(patch)
  }, [fetchRequisitions, location.search, setFilter])

  useEffect(() => {
    if (role === 'User') return
    if (plants.length === 0) {
      void fetchPlants().catch((error: unknown) =>
        setOptionsError(error instanceof Error ? error.message : 'تعذر تحميل المصانع.'),
      )
    }
  }, [fetchPlants, plants.length, role])

  useEffect(() => {
    if (role !== 'User') {
      setCanCreateRequest(role === 'Manager' || role === 'Admin')
      return
    }

    let active = true
    api.permissions.myPermissions()
      .then((permissions) => {
        if (active) setCanCreateRequest(permissions.includes('req:create'))
      })
      .catch((permissionLoadError: unknown) => {
        if (active) {
          setOptionsError(
            permissionLoadError instanceof Error
              ? permissionLoadError.message
              : 'تعذر التحقق من صلاحية إنشاء الطلبات.',
          )
        }
      })

    return () => {
      active = false
    }
  }, [role])

  useEffect(() => {
    if (!createdIdentifier) return
    successToast(`تم إنشاء الطلب ${createdIdentifier} بنجاح`)
    navigate(location.pathname, { replace: true, state: null })
  }, [createdIdentifier, location.pathname, navigate])

  const totalPages = Math.max(1, Math.ceil(requisitionTotal / PAGE_SIZE))
  const pageRows = requisitions
  const statusList = useMemo(
    () => (filters.status ? filters.status.split(',').filter(Boolean) : []),
    [filters.status]
  )
  const workflowStatusList = useMemo(
    () => (filters.workflowStatus ? filters.workflowStatus.split(',').filter(Boolean) : []),
    [filters.workflowStatus],
  )
  const statusLabel =
    statusList.length === 0
      ? 'الكل'
      : statusList.length === 1
        ? STATUS_OPTIONS.find((status) => status.value === statusList[0])?.label ?? 'مخصص'
        : 'مخصص'
  const activeFilterCount = [
    filters.search !== '',
    filters.plantId !== null,
    filters.sectorCode !== null,
    filters.status !== null,
    filters.workflowStatus !== null,
    filters.dueFrom !== null,
    filters.dueTo !== null,
    filters.createdFrom !== null,
    filters.createdTo !== null,
    filters.clientResponseStatus !== null,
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

  const toggleWorkflowStatus = (value: string) => {
    const next = workflowStatusList.includes(value)
      ? workflowStatusList.filter((status) => status !== value)
      : [...workflowStatusList, value]
    setFilter({ workflowStatus: next.length ? next.join(',') : null })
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
  const canCreateNewRequest = role !== 'User' || canCreateRequest

  return (
    <div dir="rtl" className="page mx-auto w-full">
      <header className="page-header border-b border-border/70 pb-6">
        <div>
          <h1 className="page-title">{isEmployee ? 'طلباتي' : 'طلبات الشراء'}</h1>
          <p className="page-subtitle">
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
          <Card className="grid overflow-hidden shadow-none sm:grid-cols-3">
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
        <Card className="border-destructive/30 bg-destructive/5 shadow-none">
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <p role="alert" className="text-sm text-destructive">{error}</p>
            <Button type="button" variant="outline" onClick={() => void fetchRequisitions()}>
              إعادة المحاولة
            </Button>
          </CardContent>
        </Card>
      )}

      {optionsError && (
        <Card className="border-destructive/30 bg-destructive/5 shadow-none">
          <CardContent className="p-4">
            <p role="alert" className="text-sm text-destructive">{optionsError}</p>
          </CardContent>
        </Card>
      )}

      <Card className="overflow-hidden shadow-none">
        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="space-y-1">
            <h2 id="requisitions-list-heading" className="text-base font-semibold">
              قائمة الطلبات
            </h2>
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {numberFormatter.format(requisitionTotal)} طلب
              {hasActiveFilters ? ' مطابق لعوامل التصفية' : ''}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            aria-expanded={filtersExpanded}
            aria-controls="requisition-filters-panel"
            onClick={() => setFiltersExpanded((expanded) => !expanded)}
            className="w-full sm:w-auto"
          >
            <SlidersHorizontalIcon aria-hidden="true" />
            {filtersExpanded ? 'إخفاء البحث والتصفية' : 'إظهار البحث والتصفية'}
            {hasActiveFilters && (
              <Badge variant="secondary" className="tabular-nums">
                {numberFormatter.format(activeFilterCount)}
              </Badge>
            )}
            <CaretDownIcon
              aria-hidden="true"
              className={`transition-transform ${filtersExpanded ? 'rotate-180' : ''}`}
            />
          </Button>
        </div>

        <CardContent
          id="requisition-filters-panel"
          hidden={!filtersExpanded}
          className="grid gap-4 border-t border-border/70 bg-muted/20 p-4 sm:grid-cols-2 sm:px-5 lg:grid-cols-3 xl:grid-cols-4"
        >
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="requisition-search">البحث</Label>
            <Input
              id="requisition-search"
              placeholder={isEmployee ? 'رقم الطلب أو العميل أو الموضوع' : 'المعرف أو المرجع الخارجي'}
              value={filters.search}
              onChange={(event) => setFilter({ search: event.target.value })}
            />
          </div>

          {!isEmployee && (
            <div className="space-y-2">
              <Label htmlFor="requisition-plant">المصنع</Label>
              <Select.Root
                value={filters.plantId == null ? 'all' : String(filters.plantId)}
                onValueChange={(value) =>
                  setFilter({ plantId: value === 'all' ? null : Number(value) })
                }
                itemToStringLabel={(value) => {
                  if (value === 'all') return 'كل المصانع'
                  const plant = plants.find((item) => String(item.id) === String(value))
                  return plant
                    ? `${plant.plantName} [${plant.shortCode}]`
                    : String(value ?? '')
                }}
              >
                <Select.Trigger id="requisition-plant" data-slot="base-select-trigger">
                  <Select.Value placeholder="كل المصانع" />
                </Select.Trigger>
                <Select.Portal>
                  <Select.Positioner sideOffset={4}>
                    <Select.Popup data-slot="base-select-popup">
                      <Select.List data-slot="base-select-list">
                        <Select.Item value="all" data-slot="base-select-item">
                          <Select.ItemText>كل المصانع</Select.ItemText>
                        </Select.Item>
                        {plants.map((plant) => (
                          <Select.Item
                            key={plant.id}
                            value={String(plant.id)}
                            data-slot="base-select-item"
                          >
                            <Select.ItemText>
                              {plant.plantName} [{plant.shortCode}]
                            </Select.ItemText>
                          </Select.Item>
                        ))}
                      </Select.List>
                    </Select.Popup>
                  </Select.Positioner>
                </Select.Portal>
              </Select.Root>
            </div>
          )}

          {!isEmployee && (
            <div className="space-y-2">
              <Label htmlFor="requisition-sector">القسم</Label>
              <Select.Root
                value={filters.sectorCode ?? 'all'}
                onValueChange={(value) => setFilter({ sectorCode: value === 'all' ? null : value })}
                itemToStringLabel={(value) => {
                  if (value === 'all') return 'كل الأقسام'
                  const sector = sectors.find((item) => item.code === String(value))
                  return sector
                    ? `${sector.code} - ${sector.nameArabic}`
                    : String(value ?? '')
                }}
              >
                <Select.Trigger id="requisition-sector" data-slot="base-select-trigger">
                  <Select.Value placeholder="كل الأقسام" />
                </Select.Trigger>
                <Select.Portal>
                  <Select.Positioner sideOffset={4}>
                    <Select.Popup data-slot="base-select-popup">
                      <Select.List data-slot="base-select-list">
                        <Select.Item value="all" data-slot="base-select-item">
                          <Select.ItemText>كل الأقسام</Select.ItemText>
                        </Select.Item>
                        {sectors.map((sector) => (
                          <Select.Item
                            key={sector.code}
                            value={sector.code}
                            data-slot="base-select-item"
                          >
                            <Select.ItemText>
                              {sector.code} - {sector.nameArabic}
                            </Select.ItemText>
                          </Select.Item>
                        ))}
                      </Select.List>
                    </Select.Popup>
                  </Select.Positioner>
                </Select.Portal>
              </Select.Root>
            </div>
          )}

          <div className="space-y-2">
            <Label id="requisition-status-label">حالة الطلب</Label>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  aria-labelledby="requisition-status-label"
                  className="w-full justify-between font-normal"
                >
                  <span className="truncate">{statusLabel}</span>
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

          <div className="space-y-2">
            <Label id="requisition-workflow-status-label">مرحلة سير العمل</Label>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  aria-labelledby="requisition-workflow-status-label"
                  className="w-full justify-between font-normal"
                >
                  <span className="truncate">
                    {workflowStatusList.length ? 'مخصص' : 'كل المراحل'}
                  </span>
                  <CaretDownIcon aria-hidden="true" className="text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-56">
                {Object.entries(WORKFLOW_STATUS_META).map(([value, meta]) => (
                  <DropdownMenuCheckboxItem
                    key={value}
                    checked={workflowStatusList.includes(value)}
                    onCheckedChange={() => toggleWorkflowStatus(value)}
                  >
                    {meta.label}
                  </DropdownMenuCheckboxItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setFilter({ workflowStatus: null })}>
                  إظهار كل المراحل
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {isEmployee && (
            <>
              <div className="space-y-2">
                <Label htmlFor="requisition-created-from">تاريخ الإنشاء من</Label>
                <Input
                  id="requisition-created-from"
                  type="date"
                  value={filters.createdFrom ?? ''}
                  onChange={(event) => setFilter({ createdFrom: event.target.value || null })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="requisition-created-to">تاريخ الإنشاء إلى</Label>
                <Input
                  id="requisition-created-to"
                  type="date"
                  value={filters.createdTo ?? ''}
                  onChange={(event) => setFilter({ createdTo: event.target.value || null })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="requisition-due-from">تاريخ الاستحقاق من</Label>
                <Input
                  id="requisition-due-from"
                  type="date"
                  value={filters.dueFrom ?? ''}
                  onChange={(event) => setFilter({ dueFrom: event.target.value || null })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="requisition-due-to">تاريخ الاستحقاق إلى</Label>
                <Input
                  id="requisition-due-to"
                  type="date"
                  value={filters.dueTo ?? ''}
                  onChange={(event) => setFilter({ dueTo: event.target.value || null })}
                />
              </div>
            </>
          )}

          {hasActiveFilters && (
            <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-3 xl:col-span-4">
              {filters.actionRequired && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setFilter({ actionRequired: false })}
                >
                  إجراء مطلوب مني ×
                </Button>
              )}
              {filters.clientResponseStatus && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setFilter({ clientResponseStatus: null })}
                >
                  رد العميل: {CLIENT_RESPONSE_FILTER_LABELS[filters.clientResponseStatus] ?? filters.clientResponseStatus} ×
                </Button>
              )}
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
          <Empty className="border-t border-border/70 py-12 md:py-16">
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
            <div className="border-t border-border/70">
              <Table>
                <caption className="sr-only">
                  قائمة طلبات الشراء — {numberFormatter.format(requisitionTotal)} طلب، صفحة {page} من {totalPages}
                </caption>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    {columns.map((column) => (
                      <TableHead
                        key={column.key}
                        className={
                          isEmployee
                            ? ['clientName', 'workflowStatus'].includes(column.key)
                              ? 'table-col-secondary'
                              : column.key === 'createdAt'
                                ? 'table-col-secondary text-end'
                                : undefined
                            : ['clientName', 'workflowStatus', 'assignedEmployee'].includes(column.key)
                              ? 'table-col-secondary'
                              : undefined
                        }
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
                    <TableHead className="text-center">الإجراءات</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pageRows.map((row) => {
                    const employeeAction = row.requestStatus !== 'Active'
                      ? { label: 'عرض سجل الطلب', href: `/requisitions/${row.id}` }
                      : row.workflowStatus === 'Draft'
                        ? { label: 'متابعة إعداد الطلب', href: `/requisitions/${row.id}` }
                        : row.workflowStatus === 'InProgress'
                          ? { label: 'إدارة المستندات والإجراء', href: `/requisitions/${row.id}#attachments` }
                          : row.workflowStatus === 'SentToClient'
                            ? { label: 'تسجيل رد العميل', href: `/requisitions/${row.id}#client-response` }
                            : { label: 'متابعة المراجعة', href: `/requisitions/${row.id}` }
                    return (
                      <TableRow key={row.id}>
                        <TableCell className="table-cell-primary">
                          <button
                            type="button"
                            onClick={() => openDrawer(row.id)}
                            className="rounded-sm font-mono font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <span dir="ltr">{row.identifier}</span>
                          </button>
                        </TableCell>
                        <TableCell className="table-col-secondary font-medium">{row.clientName}</TableCell>
                        {isEmployee ? (
                          <>
                            <TableCell className="max-w-64 truncate" title={row.title}>{row.title}</TableCell>
                            <TableCell><StatusBadge status={row.requestStatus} /></TableCell>
                            <TableCell className="table-col-secondary text-muted-foreground">
                              {WORKFLOW_STATUS_META[row.workflowStatus].label}
                            </TableCell>
                            <TableCell className="table-col-secondary table-numeric">
                              {formatDateShort(row.createdAt)}
                            </TableCell>
                          </>
                        ) : (
                          <>
                            <TableCell><StatusBadge status={row.requestStatus} /></TableCell>
                            <TableCell className="table-col-secondary text-muted-foreground">
                              {WORKFLOW_STATUS_META[row.workflowStatus].label}
                            </TableCell>
                            <TableCell className="table-col-secondary">{row.assignedEmployeeName ?? '—'}</TableCell>
                          </>
                        )}
                        <TableCell className="text-center">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`إجراءات الطلب ${row.identifier}`}
                                title="إجراءات"
                              >
                                <DotsThreeIcon aria-hidden="true" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="start">
                              {isEmployee && (
                                <DropdownMenuItem onSelect={() => navigate(employeeAction.href)}>
                                  {employeeAction.label}
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuItem onSelect={() => navigate(`/requisitions/${row.id}`)}>
                                عرض التفاصيل
                              </DropdownMenuItem>
                              {(isAdmin || role === 'Manager' || row.createdById === currentUserId) &&
                                row.requestStatus === 'Active' &&
                                (row.workflowStatus === 'Draft' || row.workflowStatus === 'InProgress') && (
                                <DropdownMenuItem onSelect={() => navigate(`/requisitions/${row.id}/edit`)}>
                                  تعديل
                                </DropdownMenuItem>
                              )}
                              {isEmployee && row.requestStatus === 'Active' && (
                                <DropdownMenuItem onSelect={() => navigate(`/requisitions/${row.id}#attachments`)}>
                                  المرفقات وسجل النشاط
                                </DropdownMenuItem>
                              )}
                              {canDelete && row.workflowStatus === 'Draft' && row.requestStatus === 'Active' && (
                                <>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    onSelect={() => {
                                      setDeleteTarget(row)
                                      setDeleteError(null)
                                    }}
                                    className="text-destructive focus:text-destructive"
                                  >
                                    حذف
                                  </DropdownMenuItem>
                                </>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>

            <div className="flex flex-col gap-3 border-t border-border/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <p className="text-sm tabular-nums text-muted-foreground">
                عرض {numberFormatter.format(currentRangeStart)}–
                {numberFormatter.format(currentRangeEnd)} من {numberFormatter.format(requisitionTotal)}
              </p>
              <nav aria-label="التنقل بين صفحات الطلبات" className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => goToPage(page - 1)}
                >
                  السابق
                </Button>
                <span aria-live="polite" className="min-w-24 text-center text-sm tabular-nums text-muted-foreground">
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
              <span className="font-semibold text-foreground">{deleteTarget?.identifier}</span>؟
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
