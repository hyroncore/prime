import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  CaretDownIcon,
  CaretUpDownIcon,
  CaretUpIcon,
  DotsThreeIcon,
  PlusIcon,
} from '@phosphor-icons/react'
import { Button } from '@/components/ui/button'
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
import { useToast } from '@/hooks/use-toast'
import { StatusBadge } from '@/components/StatusBadge'
import { api } from '@/lib/api'
import {
  formatDateShort,
  formatIdentifier,
  requisitionsPageLabel,
  STATUS_OPTIONS,
  WORKFLOW_STATUS_META,
} from '@/lib/format'
import { useAppStore } from '@/store'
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
  { key: 'identifier', label: 'رقم الطلب' },
  { key: 'clientName', label: 'العميل' },
  { key: 'title', label: 'الموضوع' },
  { key: 'requestStatus', label: 'حالة الطلب' },
  { key: 'workflowStatus', label: 'مرحلة سير العمل' },
  { key: 'createdAt', label: 'تاريخ الإنشاء' },
]

const PAGE_SIZE = 10
const numberFormatter = new Intl.NumberFormat('ar-LY-u-nu-latn')

function getEmployeeAction(row: RequisitionDto): { label: string; href: string } {
  if (row.requestStatus !== 'Active') {
    return { label: 'عرض سجل الطلب', href: `/requisitions/${row.id}` }
  }
  if (row.workflowStatus === 'Draft') {
    return { label: 'متابعة إعداد الطلب', href: `/requisitions/${row.id}` }
  }
  if (row.workflowStatus === 'InProgress') {
    return { label: 'إدارة المستندات والإجراء', href: `/requisitions/${row.id}#attachments` }
  }
  if (row.workflowStatus === 'SentToClient') {
    return { label: 'تسجيل رد العميل', href: `/requisitions/${row.id}#client-response` }
  }
  if (row.workflowStatus === 'ApprovedByClient') {
    return { label: 'بدء التوريد', href: `/requisitions/${row.id}` }
  }
  if (row.workflowStatus === 'UnderSupply') {
    return { label: 'تأكيد التوريد', href: `/requisitions/${row.id}` }
  }
  if (row.workflowStatus === 'Supplied') {
    return { label: 'بانتظار الأرشفة التلقائية', href: `/requisitions/${row.id}` }
  }
  return { label: 'متابعة المراجعة', href: `/requisitions/${row.id}` }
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
  const role = useAppStore((s) => s.user?.role)
  const currentUserId = useAppStore((s) => s.user?.id)
  const isEmployee = role === 'User'

  const [page, setPage] = useState(1)
  const [filtersOpen, setFiltersOpen] = useState(false)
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
    filters.status !== null,
    filters.workflowStatus !== null,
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

  const canCreateNewRequest = canCreateRequest
  const pageTitle = requisitionsPageLabel(role)

  const renderIdentifier = (row: RequisitionDto) => (
    <div className="flex min-w-0 flex-col gap-0.5">
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation()
          openDrawer(row.id)
        }}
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

  const renderWorkflowStage = (status: RequisitionDto['workflowStatus']) => (
    <span className="whitespace-nowrap text-sm font-medium text-foreground">
      {WORKFLOW_STATUS_META[status].label}
    </span>
  )

  const renderRowActions = (
    row: RequisitionDto,
    size: 'icon-sm' | 'icon-xl' = 'icon-sm',
  ) => {
    const employeeAction = isEmployee ? getEmployeeAction(row) : null
    return (
      <div
        className="inline-flex shrink-0 items-center"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.stopPropagation()}
      >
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
            {canDeleteRequest &&
              (row.createdById === currentUserId ||
                (role === 'Manager' && row.responsibleManagerId === currentUserId)) &&
              row.workflowStatus === 'Draft' && row.requestStatus === 'Active' && (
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
      </div>
    )
  }

  return (
    <div dir="rtl" className="mx-auto w-full max-w-screen-xl space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-2">
          <h1 className="text-2xl font-semibold text-foreground">{pageTitle}</h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {isEmployee
              ? 'تابع طلباتك المسندة إليك وحالتها.'
              : 'تابع طلبات الشراء وتحديث حالاتها.'}
          </p>
        </div>
        {canCreateNewRequest && (
          <Button
            type="button"
            onClick={() => navigate('/requisitions/new')}
            className="w-full shrink-0 sm:w-auto"
          >
            <PlusIcon aria-hidden="true" />
            طلب شراء جديد
          </Button>
        )}
      </header>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          <span className="min-w-0 break-words">{error}</span>
          <Button type="button" variant="outline" onClick={() => void fetchRequisitions()}>
            إعادة المحاولة
          </Button>
        </div>
      )}

      {optionsError && (
        <div
          role="alert"
          className="break-words rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          {optionsError}
        </div>
      )}

      <section aria-label="عوامل تصفية الطلبات" className="min-w-0 space-y-3">
        <Button
          type="button"
          variant="outline"
          onClick={() => setFiltersOpen((open) => !open)}
          aria-expanded={filtersOpen}
          aria-controls="requisition-filters-panel"
          className="w-full justify-between md:hidden"
        >
          تصفية
          <CaretDownIcon
            aria-hidden="true"
            className={`transition-transform ${filtersOpen ? 'rotate-180' : ''}`}
          />
        </Button>

        <div
          id="requisition-filters-panel"
          className={`${
            filtersOpen ? 'flex' : 'hidden'
          } min-w-0 flex-col gap-3 md:flex md:flex-row md:items-center`}
        >
          <div className="min-w-0 md:flex-1">
            <Input
              id="requisition-search"
              type="search"
              aria-label="البحث"
              placeholder="ابحث بالرقم أو رقم العرض أو المرجع أو الموضوع أو العميل أو الجهة"
              value={filters.search}
              onChange={(event) => setFilter({ search: event.target.value })}
            />
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                className="w-full justify-between font-normal md:w-48"
              >
                <span className="min-w-0 truncate">حالة الطلب: {statusLabel}</span>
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

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                className="w-full justify-between font-normal md:w-56"
              >
                <span className="min-w-0 truncate">
                  مرحلة سير العمل: {workflowStatusList.length ? 'مخصص' : 'كل المراحل'}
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

          {hasActiveFilters && (
            <Button
              type="button"
              variant="ghost"
              onClick={clearAllFilters}
              className="self-start text-muted-foreground md:self-auto"
            >
              مسح
            </Button>
          )}
        </div>
      </section>

      {loading && requisitions.length === 0 ? (
        <div
          className="border-t"
          aria-busy="true"
          aria-label="جارٍ تحميل الطلبات"
        >
          {Array.from({ length: 5 }).map((_, index) => (
            <div
              key={index}
              className="flex items-center gap-4 border-b py-4 last:border-b-0"
            >
              <Skeleton className="h-4 w-24 rounded" />
              <Skeleton className="hidden h-4 w-32 rounded sm:block" />
              <Skeleton className="h-5 w-16 rounded-full" />
              <Skeleton className="ms-auto size-8 rounded-md" />
            </div>
          ))}
        </div>
      ) : error && requisitions.length === 0 ? (
        <p className="border-t py-10 text-center text-sm text-muted-foreground">
          تعذر عرض الطلبات حتى اكتمال التحميل.
        </p>
      ) : requisitions.length === 0 ? (
        <div className="flex flex-col items-center gap-4 border-t px-6 py-12 text-center md:py-16">
          <p className="text-sm text-muted-foreground">
            {hasActiveFilters ? 'لا توجد نتائج مطابقة' : 'لا توجد طلبات شراء بعد'}
          </p>
          {hasActiveFilters ? (
            <Button type="button" variant="outline" onClick={clearAllFilters}>
              مسح عوامل التصفية
            </Button>
          ) : canCreateNewRequest ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => navigate('/requisitions/new')}
            >
              <PlusIcon aria-hidden="true" />
              طلب شراء جديد
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="min-w-0 border-t">
          <div className="hidden lg:block">
            <Table>
              <caption className="sr-only">
                قائمة طلبات الشراء — {numberFormatter.format(requisitionTotal)} طلب، صفحة {page} من {totalPages}
              </caption>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead scope="col" className="w-12 ps-1 text-center">#</TableHead>
                  {COLUMNS.map((column) => (
                    <TableHead
                      key={column.key}
                      scope="col"
                      className={column.key === 'createdAt' ? 'text-end' : undefined}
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
                  <TableHead scope="col" className="w-16 text-center">الإجراءات</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageRows.map((row, index) => (
                  <TableRow
                    key={row.id}
                    className="cursor-pointer"
                    onClick={() => openDrawer(row.id)}
                  >
                    <TableCell className="whitespace-nowrap ps-1 text-center text-xs tabular-nums text-muted-foreground">
                      {numberFormatter.format((page - 1) * PAGE_SIZE + index + 1)}
                    </TableCell>
                    <TableCell className="py-4">
                      {renderIdentifier(row)}
                    </TableCell>
                    <TableCell className="max-w-44 whitespace-normal py-4">
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <p
                          className="line-clamp-2 break-words font-medium leading-5"
                          title={row.clientName}
                        >
                          {row.clientName}
                        </p>
                        <p
                          className="line-clamp-2 break-words text-xs leading-5 text-muted-foreground"
                          title={row.clientCompanyName}
                        >
                          {row.clientCompanyName}
                        </p>
                      </div>
                    </TableCell>
                    <TableCell className="max-w-56 whitespace-normal py-4">
                      <p className="line-clamp-2 break-words leading-5" title={row.title}>
                        {row.title}
                      </p>
                    </TableCell>
                    <TableCell className="py-4">
                      <StatusBadge status={row.requestStatus} />
                    </TableCell>
                    <TableCell className="py-4">
                      {renderWorkflowStage(row.workflowStatus)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap py-4 text-end tabular-nums">
                      {formatDateShort(row.createdAt)}
                    </TableCell>
                    <TableCell className="py-4 text-center">
                      {renderRowActions(row)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <ul className="divide-y divide-border lg:hidden">
            {pageRows.map((row) => (
              <li
                key={row.id}
                className="min-w-0 cursor-pointer space-y-2.5 py-5"
                onClick={() => openDrawer(row.id)}
              >
                <div className="flex min-w-0 items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    {renderIdentifier(row)}
                  </div>
                  <div className="flex shrink-0 items-start gap-1">
                    <StatusBadge status={row.requestStatus} />
                    {renderRowActions(row, 'icon-xl')}
                  </div>
                </div>
                <div className="min-w-0 space-y-0.5">
                  <p
                    className="line-clamp-2 break-words text-sm font-medium leading-5"
                    title={row.clientName}
                  >
                    {row.clientName}
                  </p>
                  <p
                    className="line-clamp-2 break-words text-xs leading-5 text-muted-foreground"
                    title={row.clientCompanyName}
                  >
                   {row.clientCompanyName}
                  </p>
                </div>
                <p
                  className="line-clamp-2 break-words text-sm leading-5 text-foreground"
                  title={row.title}
                >
                  {row.title}
                </p>
                <p className="text-sm font-medium leading-5 text-foreground">
                  {renderWorkflowStage(row.workflowStatus)}
                </p>
              </li>
            ))}
          </ul>

          <div className="flex flex-col gap-3 border-t py-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm tabular-nums text-muted-foreground" aria-live="polite">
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
            )}
          </div>
        </div>
      )}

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
