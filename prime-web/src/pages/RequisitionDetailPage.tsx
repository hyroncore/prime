import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowRightIcon,
  CaretDownIcon,
  DownloadSimpleIcon,
  DotsThreeIcon,
  PencilSimpleIcon,
  PrinterIcon,
  TrashIcon,
  UploadSimpleIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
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
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { StatusBadge } from '@/components/StatusBadge'
import { useToast } from '@/hooks/use-toast'
import { api } from '@/lib/api'
import {
  ATTACHMENT_ALLOWED_EXTENSIONS,
  AUDIT_ACTION_META,
  formatBytes,
  formatDate,
  formatDateTime,
  getClientResponseStatusLabel,
  getCurrentVersion,
  getPartTypeLabel,
  getReviewReasonLabel,
  getWorkflowStatusLabel,
  OFFER_MODE_LABELS,
  validateAttachment,
} from '@/lib/format'
import type {
  AttachmentDto,
  ClientPartResponseDto,
  ClientResponseStatus,
  OfferPartDto,
  OfferPartType,
  OfferPartVersionDto,
  RequisitionDto,
} from '@/lib/types'
import { useAppStore } from '@/store'

type ClientResponseType = Exclude<ClientResponseStatus, 'Pending' | 'Superseded'>
type ReviewDialogAction = 'approve' | 'confirm-unchanged' | 'changes-required'

type ActionDialogState =
  | { kind: 'create-version'; partType: OfferPartType }
  | { kind: 'submit-review'; partType: OfferPartType; version: OfferPartVersionDto }
  | { kind: 'review'; partType: OfferPartType; version: OfferPartVersionDto }
  | { kind: 'send' }
  | { kind: 'record-response'; response: ClientPartResponseDto }

interface ResponseEntry {
  response: ClientPartResponseDto
  roundSubmittedAt: string
  roundId: number
}

interface SendOptions {
  firstSend: boolean
  combined: boolean
  split: boolean
  parts: OfferPartType[]
}

interface BandLine {
  key: string
  partLabel?: string
  text: string
  description?: string
  tone?: 'default' | 'warning'
  action?: { label: string; onClick: () => void }
}

const ACCEPTED_ATTACHMENTS = ATTACHMENT_ALLOWED_EXTENSIONS.join(',')

function toDateTimeLocalValue(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function getOrderedParts(detail: RequisitionDto): OfferPartDto[] {
  return [...(detail.parts ?? [])].sort((a, b) => {
    const rank = (type: OfferPartType) => (type === 'Technical' ? 0 : 1)
    return rank(a.partType) - rank(b.partType)
  })
}

function getPart(detail: RequisitionDto, partType: OfferPartType): OfferPartDto | undefined {
  return (detail.parts ?? []).find((part) => part.partType === partType)
}

function getCurrentVersionFor(
  detail: RequisitionDto,
  partType: OfferPartType,
): OfferPartVersionDto | undefined {
  return getCurrentVersion(getPart(detail, partType))
}

function getResponsesForVersion(detail: RequisitionDto, versionId: number): ResponseEntry[] {
  const entries: ResponseEntry[] = []
  for (const round of detail.clientResponseRounds ?? []) {
    for (const response of round.responses) {
      if (response.offerPartVersionId !== versionId) continue
      entries.push({ response, roundSubmittedAt: round.submittedAt, roundId: round.id })
    }
  }
  return entries.sort(
    (a, b) =>
      Date.parse(a.roundSubmittedAt) - Date.parse(b.roundSubmittedAt) ||
      a.roundId - b.roundId ||
      a.response.id - b.response.id,
  )
}

function getLatestResponseForVersion(
  detail: RequisitionDto,
  versionId: number,
): ClientPartResponseDto | undefined {
  const entries = getResponsesForVersion(detail, versionId)
  return entries[entries.length - 1]?.response
}

function hasNoNonSupersededResponse(detail: RequisitionDto, versionId: number): boolean {
  return getResponsesForVersion(detail, versionId).every(
    ({ response }) => response.status === 'Superseded',
  )
}

function isClientApproved(detail: RequisitionDto, versionId: number): boolean {
  return getLatestResponseForVersion(detail, versionId)?.status === 'Approved'
}

function getResponsesForPart(detail: RequisitionDto, partType: OfferPartType): ResponseEntry[] {
  const entries: ResponseEntry[] = []
  for (const round of detail.clientResponseRounds ?? []) {
    for (const response of round.responses) {
      if (response.partType !== partType) continue
      entries.push({ response, roundSubmittedAt: round.submittedAt, roundId: round.id })
    }
  }
  return entries.sort(
    (a, b) =>
      Date.parse(b.roundSubmittedAt) - Date.parse(a.roundSubmittedAt) ||
      b.roundId - a.roundId ||
      b.response.id - a.response.id,
  )
}

function isFinancialGateSatisfied(detail: RequisitionDto): boolean {
  const technicalVersion = getCurrentVersionFor(detail, 'Technical')
  if (detail.offerMode === 'Split') {
    return technicalVersion ? isClientApproved(detail, technicalVersion.id) : false
  }
  if (detail.offerMode === 'Combined') return true
  return technicalVersion?.workflowStatus === 'Approved'
}

function isAllowedToSend(
  detail: RequisitionDto,
  part: OfferPartDto,
  version: OfferPartVersionDto,
): boolean {
  if (detail.requestStatus !== 'Active') return false
  if (version.workflowStatus !== 'Approved') return false
  if (part.partType === 'Financial' && !isFinancialGateSatisfied(detail)) return false
  return true
}

function getSendOptions(detail: RequisitionDto): SendOptions {
  const technicalPart = getPart(detail, 'Technical')
  const financialPart = getPart(detail, 'Financial')
  const technicalVersion = getCurrentVersion(technicalPart)
  const financialVersion = getCurrentVersion(financialPart)

  const technicalSendable =
    technicalPart != null &&
    technicalVersion != null &&
    isAllowedToSend(detail, technicalPart, technicalVersion) &&
    hasNoNonSupersededResponse(detail, technicalVersion.id)
  const financialSendable =
    financialPart != null &&
    financialVersion != null &&
    isAllowedToSend(detail, financialPart, financialVersion) &&
    hasNoNonSupersededResponse(detail, financialVersion.id)

  if (!detail.offerMode) {
    return {
      firstSend: true,
      combined: technicalSendable && financialSendable,
      split: technicalSendable,
      parts: [],
    }
  }

  const parts: OfferPartType[] = []
  if (technicalSendable) parts.push('Technical')
  if (financialSendable) parts.push('Financial')
  return { firstSend: false, combined: false, split: false, parts }
}

function getBlockedFinancialReason(
  detail: RequisitionDto,
  financialPart: OfferPartDto,
): string | null {
  if (detail.requestStatus !== 'Active') return null
  const version = getCurrentVersion(financialPart)
  if (!version) return null

  if (version.workflowStatus === 'NeedsReview') {
    return 'العرض المالي بانتظار مراجعة المدير بعد تعديل العرض الفني.'
  }
  if (version.workflowStatus === 'Approved' && !isFinancialGateSatisfied(detail)) {
    if (detail.offerMode === 'Split') {
      return 'لا يمكن إرسال العرض المالي قبل موافقة العميل على العرض الفني.'
    }
    if (!detail.offerMode) {
      return 'لا يمكن إرسال العرض المالي إلا بعد اعتماد العرض الفني.'
    }
  }
  return null
}

function canCreateNextVersion(detail: RequisitionDto, part: OfferPartDto): boolean {
  if (detail.requestStatus !== 'Active') return false
  const current = getCurrentVersion(part)
  if (!current) return true
  if (current.workflowStatus === 'ChangesRequested') return true
  const latest = getLatestResponseForVersion(detail, current.id)
  return latest?.status === 'ChangesRequested' || latest?.status === 'DiscountRequested'
}

export function RequisitionDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const requisitionId = Number(id)
  const user = useAppStore((state) => state.user)
  const { toast } = useToast()

  const [detail, setDetail] = useState<RequisitionDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [permissions, setPermissions] = useState<Set<string>>(() => new Set())
  const [permissionsError, setPermissionsError] = useState<string | null>(null)
  const [actionDialog, setActionDialog] = useState<ActionDialogState | null>(null)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [downloadingId, setDownloadingId] = useState<number | null>(null)
  const [removingId, setRemovingId] = useState<number | null>(null)
  const [uploadingVersionId, setUploadingVersionId] = useState<number | null>(null)

  const loadDetail = useCallback(async () => {
    if (!Number.isFinite(requisitionId)) {
      setLoadError('طلب غير صالح')
      setLoading(false)
      return
    }
    setLoading(true)
    setLoadError(null)
    try {
      const data = await api.requisitions.detail(requisitionId)
      setDetail(data)
    } catch (error) {
      setDetail(null)
      setLoadError(error instanceof Error ? error.message : 'تعذر تحميل بيانات الطلب')
    } finally {
      setLoading(false)
    }
  }, [requisitionId])

  const loadPermissions = useCallback(async () => {
    try {
      const list = await api.permissions.myPermissions()
      setPermissions(new Set(list))
      setPermissionsError(null)
    } catch (error) {
      setPermissionsError(
        error instanceof Error ? error.message : 'تعذر التحقق من صلاحيات الطلب.',
      )
    }
  }, [])

  useEffect(() => {
    void loadDetail()
    void loadPermissions()
  }, [loadDetail, loadPermissions])

  const handleDownload = async (attachment: AttachmentDto) => {
    setDownloadingId(attachment.id)
    try {
      const blob = await api.attachments.download(attachment.id)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = attachment.fileName
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) {
      toast({
        title: error instanceof Error ? error.message : 'تعذر تنزيل المرفق.',
        variant: 'destructive',
      })
    } finally {
      setDownloadingId(null)
    }
  }

  const handleUpload = async (versionId: number, file: File) => {
    if (!detail) return
    const validationError = validateAttachment(file)
    if (validationError) {
      toast({ title: validationError, variant: 'destructive' })
      return
    }
    setUploadingVersionId(versionId)
    try {
      await api.requisitions.attachments.upload(detail.id, file, versionId)
      const refreshed = await api.requisitions.detail(detail.id)
      setDetail(refreshed)
      toast({ title: 'تم رفع المرفق' })
    } catch (error) {
      toast({
        title: error instanceof Error ? error.message : 'تعذر رفع المرفق.',
        variant: 'destructive',
      })
    } finally {
      setUploadingVersionId(null)
    }
  }

  const handleRemoveAttachment = async (attachment: AttachmentDto) => {
    if (!detail) return
    setRemovingId(attachment.id)
    try {
      await api.requisitions.attachments.remove(attachment.id)
      const refreshed = await api.requisitions.detail(detail.id)
      setDetail(refreshed)
      toast({ title: 'تم حذف المرفق' })
    } catch (error) {
      toast({
        title: error instanceof Error ? error.message : 'تعذر حذف المرفق.',
        variant: 'destructive',
      })
    } finally {
      setRemovingId(null)
    }
  }

  if (loading) {
    return (
      <div dir="rtl" className="mx-auto w-full max-w-screen-xl space-y-6">
        <PageBreadcrumb />
        <Skeleton className="h-8 w-48 rounded-lg" />
        <Skeleton className="h-24 w-full rounded-2xl" />
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="space-y-4">
            <Skeleton className="h-32 w-full rounded-2xl" />
            <Skeleton className="h-48 w-full rounded-2xl" />
            <Skeleton className="h-48 w-full rounded-2xl" />
          </div>
          <div className="space-y-4">
            <Skeleton className="h-56 w-full rounded-2xl" />
            <Skeleton className="h-16 w-full rounded-2xl" />
          </div>
        </div>
      </div>
    )
  }

  if (loadError || !detail) {
    return (
      <div dir="rtl" className="mx-auto w-full max-w-screen-xl space-y-6">
        <PageBreadcrumb />
        <Card>
          <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
            <h1 className="text-lg font-bold">{loadError ?? 'الطلب غير موجود'}</h1>
            <p className="text-sm text-muted-foreground">
              قد يكون الطلب محذوفاً أو أن الرابط غير صحيح
            </p>
            {loadError && (
              <Button type="button" variant="outline" onClick={() => void loadDetail()}>
                إعادة المحاولة
              </Button>
            )}
          </div>
        </Card>
      </div>
    )
  }

  const parts = getOrderedParts(detail)
  const auditLogs = detail.auditLogs ?? []
  const rounds = detail.clientResponseRounds ?? []
  const userId = user?.id
  const isAdmin = user?.role === 'Admin'
  const isActive = detail.requestStatus === 'Active'
  const isAssignedEmployee = userId != null && detail.createdById === userId
  const canManage =
    !isAdmin &&
    (isAssignedEmployee ||
      (user?.role === 'Manager' && userId != null && detail.responsibleManagerId === userId))
  const canEdit = isActive && canManage && permissions.has('req:edit')
  const canDelete =
    isActive &&
    canManage &&
    permissions.has('req:delete') &&
    rounds.length === 0
  const canCancel = isActive && canManage && user?.role === 'Manager'
  const canSubmitReview =
    isActive &&
    isAssignedEmployee &&
    permissions.has('req:submit_review')
  const canReview =
    isActive &&
    canManage &&
    user?.role === 'Manager' &&
    permissions.has('req:review_action')
  const canSend =
    isActive &&
    isAssignedEmployee &&
    permissions.has('req:request_submit')
  const canUpload = isActive && canManage
  const canRemoveAttachments = canEdit

  const sendOptions = getSendOptions(detail)
  const bandLines: BandLine[] = []

  if (!isActive) {
    const closedText =
      detail.listStatus === 'Completed'
        ? 'اكتمل الطلب واعتمد العميل العرض.'
        : detail.listStatus === 'ClientRejected'
          ? 'رفض العميل العرض وأُلغي الطلب.'
          : detail.listStatus === 'Cancelled'
            ? 'تم إلغاء الطلب.'
            : 'الطلب مغلق.'
    bandLines.push({ key: 'closed', text: closedText })
  } else {
    const hasFirstSend = !detail.offerMode && (sendOptions.combined || sendOptions.split)
    if (hasFirstSend) {
      const description = sendOptions.combined
        ? 'العرض الفني والمالي جاهزان للإرسال؛ يمكن الإرسال مجمّعاً أو مقسّماً بالفني فقط.'
        : 'العرض الفني جاهز للإرسال إلى العميل.'
      if (canSend) {
        bandLines.push({
          key: 'send-first',
          partLabel: 'إرسال العرض',
          text: 'جاهز للإرسال إلى العميل',
          description,
          action: {
            label: 'إرسال إلى العميل',
            onClick: () => setActionDialog({ kind: 'send' }),
          },
        })
      } else {
        bandLines.push({
          key: 'send-first',
          partLabel: 'إرسال العرض',
          text: 'بانتظار الموظف لإرسال العرض إلى العميل',
          description,
        })
      }
    }

    for (const part of parts) {
      const type = part.partType
      const label = getPartTypeLabel(type)
      const current = getCurrentVersion(part)

      if (!current) {
        if (canEdit && canCreateNextVersion(detail, part)) {
          bandLines.push({
            key: `${type}-create`,
            partLabel: label,
            text: 'لا توجد نسخة بعد',
            action: {
              label: 'إنشاء نسخة جديدة',
              onClick: () => setActionDialog({ kind: 'create-version', partType: type }),
            },
          })
        } else {
          bandLines.push({
            key: `${type}-wait`,
            partLabel: label,
            text: 'بانتظار الموظف لإنشاء النسخة الأولى',
          })
        }
        continue
      }

      const latest = getLatestResponseForVersion(detail, current.id)
      const clientRequestedChange =
        latest?.status === 'ChangesRequested' || latest?.status === 'DiscountRequested'
      const coveredByFirstSend =
        hasFirstSend &&
        current.workflowStatus === 'Approved' &&
        hasNoNonSupersededResponse(detail, current.id) &&
        (type === 'Technical' || sendOptions.combined)
      if (coveredByFirstSend) continue

      if (current.workflowStatus === 'Draft') {
        if (canSubmitReview) {
          bandLines.push({
            key: `${type}-submit`,
            partLabel: label,
            text: `النسخة ${current.versionNumber} جاهزة للمراجعة`,
            description: 'أرسل المسودة الحالية إلى المدير للمراجعة.',
            action: {
              label: 'إرسال للمراجعة',
              onClick: () =>
                setActionDialog({ kind: 'submit-review', partType: type, version: current }),
            },
          })
        } else {
          bandLines.push({
            key: `${type}-wait`,
            partLabel: label,
            text: 'بانتظار الموظف لإرسال المسودة للمراجعة',
          })
        }
      } else if (current.workflowStatus === 'InReview') {
        if (canReview) {
          bandLines.push({
            key: `${type}-review`,
            partLabel: label,
            text: `مراجعة النسخة ${current.versionNumber}`,
            description: 'اعتماد النسخة أو طلب تعديلات عليها.',
            action: {
              label: 'مراجعة النسخة',
              onClick: () =>
                setActionDialog({ kind: 'review', partType: type, version: current }),
            },
          })
        } else {
          bandLines.push({
            key: `${type}-wait`,
            partLabel: label,
            text: 'بانتظار مراجعة المدير',
          })
        }
      } else if (current.workflowStatus === 'NeedsReview') {
        if (type === 'Financial' && canReview) {
          bandLines.push({
            key: `${type}-review`,
            partLabel: label,
            text: `مراجعة النسخة المالية ${current.versionNumber}`,
            description: 'تأكيد بقاء العرض المالي دون تغيير أو طلب تعديلات.',
            action: {
              label: 'مراجعة النسخة المالية',
              onClick: () =>
                setActionDialog({ kind: 'review', partType: type, version: current }),
            },
          })
        } else {
          bandLines.push({
            key: `${type}-wait`,
            partLabel: label,
            text: 'بانتظار المراجعة المالية من المدير',
          })
        }
      } else if (current.workflowStatus === 'ChangesRequested' || clientRequestedChange) {
        if (canEdit && canCreateNextVersion(detail, part)) {
          const description =
            latest?.status === 'DiscountRequested'
              ? 'طلب العميل خصماً على العرض المالي.'
              : latest?.status === 'ChangesRequested'
                ? 'طلب العميل تغييرات على النسخة الحالية.'
                : 'طُلبت تعديلات على النسخة الحالية.'
          bandLines.push({
            key: `${type}-create`,
            partLabel: label,
            text: 'إنشاء نسخة جديدة للتعديل',
            description,
            action: {
              label: 'إنشاء نسخة جديدة',
              onClick: () => setActionDialog({ kind: 'create-version', partType: type }),
            },
          })
        } else {
          bandLines.push({
            key: `${type}-wait`,
            partLabel: label,
            text: 'بانتظار الموظف لإنشاء نسخة جديدة',
          })
        }
      } else if (current.workflowStatus === 'Approved') {
        if (latest?.status === 'Pending') {
          if (canSend) {
            bandLines.push({
              key: `${type}-record`,
              partLabel: label,
              text: 'بانتظار تسجيل رد العميل',
              description: 'سجّل رد العميل على النسخة الحالية.',
              action: {
                label: 'تسجيل رد العميل',
                onClick: () =>
                  setActionDialog({ kind: 'record-response', response: latest }),
              },
            })
          } else {
            bandLines.push({
              key: `${type}-wait`,
              partLabel: label,
              text: isAssignedEmployee
                ? 'بانتظار تسجيل رد العميل'
                : 'بانتظار رد العميل',
            })
          }
        } else if (latest?.status === 'Approved') {
          continue
        } else if (detail.offerMode) {
          const sendable =
            isAllowedToSend(detail, part, current) &&
            hasNoNonSupersededResponse(detail, current.id)
          if (sendable) {
            if (canSend) {
              bandLines.push({
                key: `${type}-send`,
                partLabel: label,
                text: `النسخة ${current.versionNumber} جاهزة للإرسال`,
                description: 'أرسل الجزء المتغير إلى العميل.',
                action: {
                  label: 'إرسال إلى العميل',
                  onClick: () => setActionDialog({ kind: 'send' }),
                },
              })
            } else {
              bandLines.push({
                key: `${type}-wait`,
                partLabel: label,
                text: 'بانتظار الموظف لإرسال الجزء إلى العميل',
              })
            }
          } else {
            const reason =
              type === 'Financial' ? getBlockedFinancialReason(detail, part) : null
            if (reason) {
              bandLines.push({
                key: `${type}-blocked`,
                partLabel: label,
                text: 'العرض المالي محجوب حالياً',
                description: reason,
                tone: 'warning',
              })
            }
          }
        } else {
          const reason =
            type === 'Financial' ? getBlockedFinancialReason(detail, part) : null
          if (reason) {
            bandLines.push({
              key: `${type}-blocked`,
              partLabel: label,
              text: 'العرض المالي محجوب حالياً',
              description: reason,
              tone: 'warning',
            })
          }
        }
      } else {
        bandLines.push({
          key: `${type}-wait`,
          partLabel: label,
          text: 'بانتظار تحديث حالة الجزء',
        })
      }
    }

    if (bandLines.length === 0) {
      bandLines.push({ key: 'none', text: 'لا يوجد إجراء مطلوب منك حالياً.' })
    }
  }

  const detailItems: { label: string; value: string; ltr?: boolean; numeric?: boolean }[] = [
    { label: 'المرجع الخارجي', value: detail.externalRef, ltr: true },
    { label: 'تاريخ الاستلام', value: formatDate(detail.receivedAt), numeric: true },
    { label: 'تاريخ الاستحقاق', value: formatDate(detail.dueDate), numeric: true },
    {
      label: 'القسم',
      value: [detail.sectorCode, detail.sectorName].filter(Boolean).join(' - '),
    },
    ...(detail.assignedEmployeeName
      ? [{ label: 'الموظف المسؤول', value: detail.assignedEmployeeName }]
      : []),
  ].filter((item) => Boolean(item.value) && item.value !== '—')

  return (
    <div dir="rtl" className="mx-auto w-full max-w-screen-xl space-y-5">
      <header className="space-y-4">
        <PageBreadcrumb />
        <Card>
          <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h1
                  dir="ltr"
                  className="text-2xl font-bold tabular-nums text-foreground"
                >
                  {detail.identifier}
                </h1>
                <StatusBadge status={detail.listStatus} />
                {detail.offerMode && (
                  <Badge variant="outline" className="font-normal">
                    {OFFER_MODE_LABELS[detail.offerMode] ?? detail.offerMode}
                  </Badge>
                )}
              </div>
              <p className="break-words text-lg font-bold leading-snug text-foreground">
                {detail.title}
              </p>
              <div className="space-y-0.5 text-sm">
                <p className="break-words font-medium text-foreground">{detail.clientName}</p>
                {detail.clientCompanyName && (
                  <p className="break-words text-muted-foreground">
                    الجهة: {detail.clientCompanyName}
                  </p>
                )}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1 self-start">
              <Button
                type="button"
                variant="ghost"
                onClick={() => navigate(`/requisitions/${detail.id}/print`)}
              >
                <PrinterIcon aria-hidden="true" />
                طباعة
              </Button>
              {(canEdit || canCancel || canDelete) && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="إجراءات الطلب"
                      title="إجراءات"
                    >
                      <DotsThreeIcon aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-44">
                    {canEdit && (
                      <DropdownMenuItem
                        onSelect={() => navigate(`/requisitions/${detail.id}/edit`)}
                      >
                        <PencilSimpleIcon aria-hidden="true" />
                        تعديل
                      </DropdownMenuItem>
                    )}
                    {canCancel && (
                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={() => setCancelOpen(true)}
                      >
                        إلغاء الطلب
                      </DropdownMenuItem>
                    )}
                    {canDelete && (
                      <>
                        {(canEdit || canCancel) && <DropdownMenuSeparator />}
                        <DropdownMenuItem
                          variant="destructive"
                          onSelect={() => setDeleteOpen(true)}
                        >
                          <TrashIcon aria-hidden="true" />
                          حذف الطلب
                        </DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          </div>
        </Card>
      </header>

      {permissionsError && (
        <Alert variant="error">
          <WarningCircleIcon aria-hidden="true" />
          <AlertTitle>تعذر التحقق من الصلاحيات</AlertTitle>
          <AlertDescription>
            <span>{permissionsError}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start"
              onClick={() => void loadPermissions()}
            >
              إعادة المحاولة
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <div className="grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-4">
          <section aria-labelledby="required-now-heading">
            <Card className={bandLines.some((line) => line.action) ? 'border-primary/25' : undefined}>
              <div className="border-b px-4 py-3 sm:px-5">
                <h2 id="required-now-heading" className="text-sm font-bold text-foreground">
                  المطلوب الآن
                </h2>
              </div>
              <ul className="divide-y divide-border px-4 sm:px-5">
                {bandLines.map((line) => (
                  <li
                    key={line.key}
                    className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-0.5">
                      {line.partLabel && (
                        <p className="text-xs font-medium text-muted-foreground">
                          {line.partLabel}
                        </p>
                      )}
                      <p
                        className={
                          line.tone === 'warning'
                            ? 'text-sm font-medium text-amber-800 dark:text-amber-300'
                            : 'text-sm font-medium text-foreground'
                        }
                      >
                        {line.text}
                      </p>
                      {line.description && (
                        <p className="text-xs leading-relaxed text-muted-foreground">
                          {line.description}
                        </p>
                      )}
                    </div>
                    {line.action && (
                      <Button
                        type="button"
                        onClick={line.action.onClick}
                        className="w-full shrink-0 sm:w-auto"
                      >
                        {line.action.label}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          </section>

          <section aria-label="أجزاء العرض" className="space-y-4">
            {parts.length === 0 ? (
              <Card>
                <p className="p-6 text-center text-sm text-muted-foreground">
                  لا توجد أجزاء عرض لهذا الطلب.
                </p>
              </Card>
            ) : (
              parts.map((part) => (
                <PartCard
                  key={part.id}
                  detail={detail}
                  part={part}
                  canUpload={canUpload}
                  canRemoveAttachments={canRemoveAttachments}
                  downloadingId={downloadingId}
                  removingId={removingId}
                  uploadingVersionId={uploadingVersionId}
                  onDownload={(attachment) => void handleDownload(attachment)}
                  onRemove={(attachment) => void handleRemoveAttachment(attachment)}
                  onUpload={(versionId, file) => void handleUpload(versionId, file)}
                />
              ))
            )}
          </section>
        </div>

        <aside className="min-w-0 space-y-4">
          <Card>
            <div className="border-b px-4 py-3">
              <h2 className="text-sm font-bold text-foreground">تفاصيل الطلب</h2>
            </div>
            <dl className="space-y-3 p-4">
              {detailItems.map((item) => (
                <DetailField key={item.label} {...item} />
              ))}
            </dl>
            {detail.clientNotes?.trim() && (
              <div className="space-y-1.5 border-t px-4 py-3">
                <h3 className="text-sm font-bold text-foreground">ملاحظات العميل</h3>
                <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">
                  {detail.clientNotes}
                </p>
              </div>
            )}
          </Card>

          <Card>
            <AuditLogSection logs={auditLogs} />
          </Card>
        </aside>
      </div>

      {actionDialog?.kind === 'create-version' && (
        <CreateVersionDialog
          requisitionId={detail.id}
          partType={actionDialog.partType}
          onClose={() => setActionDialog(null)}
          onUpdated={(updated) => setDetail(updated)}
        />
      )}
      {actionDialog?.kind === 'submit-review' && (
        <SubmitReviewDialog
          requisitionId={detail.id}
          partType={actionDialog.partType}
          version={actionDialog.version}
          onClose={() => setActionDialog(null)}
          onUpdated={(updated) => setDetail(updated)}
        />
      )}
      {actionDialog?.kind === 'review' && (
        <ReviewDialog
          requisitionId={detail.id}
          partType={actionDialog.partType}
          version={actionDialog.version}
          mode={actionDialog.version.workflowStatus === 'NeedsReview' ? 'needs-review' : 'in-review'}
          onClose={() => setActionDialog(null)}
          onUpdated={(updated) => setDetail(updated)}
        />
      )}
      {actionDialog?.kind === 'send' && (
        <SendDialog
          requisitionId={detail.id}
          detail={detail}
          onClose={() => setActionDialog(null)}
          onUpdated={(updated) => setDetail(updated)}
        />
      )}
      {actionDialog?.kind === 'record-response' && (
        <RecordResponseDialog
          requisitionId={detail.id}
          response={actionDialog.response}
          onClose={() => setActionDialog(null)}
          onUpdated={(updated) => setDetail(updated)}
        />
      )}
      {cancelOpen && (
        <CancelRequestDialog
          requisitionId={detail.id}
          onClose={() => setCancelOpen(false)}
          onUpdated={(updated) => setDetail(updated)}
        />
      )}
      {deleteOpen && (
        <DeleteRequestDialog
          requisitionId={detail.id}
          identifier={detail.identifier}
          onClose={() => setDeleteOpen(false)}
        />
      )}
    </div>
  )
}

function PageBreadcrumb() {
  return (
    <nav
      aria-label="مسار التنقل"
      className="flex min-w-0 flex-wrap items-center gap-1.5 text-sm text-muted-foreground"
    >
      <Link
        to="/requisitions"
        className="inline-flex items-center gap-1 rounded-sm transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
      >
        <ArrowRightIcon aria-hidden="true" className="size-4" />
        الطلبات
      </Link>
      <span aria-hidden="true" className="text-muted-foreground/60">
        /
      </span>
      <span aria-current="page" className="text-foreground">
        تفاصيل الطلب
      </span>
    </nav>
  )
}

function DetailField({
  label,
  value,
  ltr = false,
  numeric = false,
}: {
  label: string
  value: string
  ltr?: boolean
  numeric?: boolean
}) {
  return (
    <div className="grid min-w-0 grid-cols-[6.5rem_minmax(0,1fr)] items-baseline gap-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd
        className={`min-w-0 break-words text-sm font-medium text-foreground ${numeric ? 'tabular-nums' : ''}`}
      >
        {ltr || numeric ? <bdi dir="ltr">{value}</bdi> : value}
      </dd>
    </div>
  )
}

function CompactText({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 space-y-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
        {value}
      </dd>
    </div>
  )
}

function AuditLogSection({
  logs,
}: {
  logs: NonNullable<RequisitionDto['auditLogs']>
}) {
  const [open, setOpen] = useState(false)

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger
        type="button"
        className="flex w-full items-center justify-between gap-2 rounded-2xl px-4 py-3 text-start transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
      >
        <span className="text-sm font-bold text-foreground">
          سجل النشاط ({logs.length})
        </span>
        <CaretDownIcon
          aria-hidden="true"
          className={`size-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="border-t p-4">
          {logs.length === 0 ? (
            <p className="text-center text-xs text-muted-foreground">لا توجد سجلات نشاط</p>
          ) : (
            <ol className="space-y-4">
              {logs.map((log) => {
                const actionMeta = AUDIT_ACTION_META[log.action] ?? {
                  label: log.action,
                  tone: 'bg-muted text-muted-foreground border-border',
                }
                const transition =
                  log.statusFrom && log.statusTo
                    ? `من ${getWorkflowStatusLabel(log.statusFrom)} إلى ${getWorkflowStatusLabel(log.statusTo)}`
                    : log.statusFrom
                      ? `من ${getWorkflowStatusLabel(log.statusFrom)}`
                      : log.statusTo
                        ? `إلى ${getWorkflowStatusLabel(log.statusTo)}`
                        : null
                return (
                  <li
                    key={log.id}
                    className="relative min-w-0 border-s border-border ps-3.5 last:border-transparent"
                  >
                    <span
                      aria-hidden="true"
                      className={`absolute start-[-4px] top-1.5 h-2 w-2 rounded-full border ${actionMeta.tone}`}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-medium text-foreground">{actionMeta.label}</p>
                      <time
                        className="text-[11px] text-muted-foreground tabular-nums"
                        dateTime={log.createdAt}
                      >
                        {formatDateTime(log.createdAt)}
                      </time>
                    </div>
                    {transition && (
                      <p className="mt-1 text-xs text-muted-foreground">{transition}</p>
                    )}
                    {log.actorDisplayName && (
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        بواسطة {log.actorDisplayName}
                      </p>
                    )}
                    {log.notes && (
                      <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-relaxed text-muted-foreground">
                        {log.notes}
                      </p>
                    )}
                  </li>
                )
              })}
            </ol>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}

interface PartCardProps {
  detail: RequisitionDto
  part: OfferPartDto
  canUpload: boolean
  canRemoveAttachments: boolean
  downloadingId: number | null
  removingId: number | null
  uploadingVersionId: number | null
  onDownload: (attachment: AttachmentDto) => void
  onRemove: (attachment: AttachmentDto) => void
  onUpload: (versionId: number, file: File) => void
}

function PartCard({
  detail,
  part,
  canUpload,
  canRemoveAttachments,
  downloadingId,
  removingId,
  uploadingVersionId,
  onDownload,
  onRemove,
  onUpload,
}: PartCardProps) {
  const current = getCurrentVersion(part)
  const label = getPartTypeLabel(part.partType)
  const oldVersions = part.versions
    .filter((version) => version.id !== current?.id)
    .sort((a, b) => b.versionNumber - a.versionNumber)
  const latestResponse = current
    ? getLatestResponseForVersion(detail, current.id)
    : undefined
  const historyResponses = getResponsesForPart(detail, part.partType).filter(
    ({ response }) => response.id !== latestResponse?.id,
  )
  const blockedReason =
    part.partType === 'Financial' ? getBlockedFinancialReason(detail, part) : null
  const canUploadCurrent =
    canUpload && current != null && current.workflowStatus === 'Draft'
  const removableIds = new Set<number>()
  if (canRemoveAttachments && current?.workflowStatus === 'Draft') {
    for (const attachment of current.attachments) removableIds.add(attachment.id)
  }
  const uploadingCurrent =
    current != null && uploadingVersionId === current.id
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [oldVersionsOpen, setOldVersionsOpen] = useState(false)
  const [oldResponsesOpen, setOldResponsesOpen] = useState(false)

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !current) return
    onUpload(current.id, file)
  }

  return (
    <Card className="min-w-0 overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3 sm:px-5">
        <h2 className="text-base font-bold text-foreground">{label}</h2>
        {current ? (
          <>
            <Badge variant="secondary" className="font-normal">
              النسخة {current.versionNumber}
            </Badge>
            <StatusBadge status={current.workflowStatus} />
            {current.reviewReason && (
              <span className="text-xs text-muted-foreground">
                {getReviewReasonLabel(current.reviewReason)}
              </span>
            )}
          </>
        ) : (
          <span className="text-sm text-muted-foreground">لا توجد نسخة بعد</span>
        )}
      </div>

      {!current ? (
        <p className="p-4 text-sm text-muted-foreground sm:p-5">
          لم تُنشأ نسخة لهذا الجزء بعد.
        </p>
      ) : (
        <div className="space-y-4 p-4 sm:p-5">
          {blockedReason && (
            <Alert variant="warning">
              <WarningCircleIcon aria-hidden="true" />
              <AlertTitle>العرض المالي محجوب</AlertTitle>
              <AlertDescription>{blockedReason}</AlertDescription>
            </Alert>
          )}

          {(current.changeNote || current.submittedNotes || current.reviewNotes) && (
            <dl className="space-y-2">
              {current.changeNote && (
                <CompactText label="ملاحظة التغيير" value={current.changeNote} />
              )}
              {current.submittedNotes && (
                <CompactText
                  label="ملاحظات الإرسال للمراجعة"
                  value={current.submittedNotes}
                />
              )}
              {current.reviewNotes && (
                <CompactText label="ملاحظات المراجعة" value={current.reviewNotes} />
              )}
            </dl>
          )}

          {latestResponse && (
            <section className="space-y-2 border-t pt-4">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-foreground">رد العميل</h3>
                <Badge variant="outline" className="font-normal">
                  {getClientResponseStatusLabel(latestResponse.status)}
                </Badge>
              </div>
              {(latestResponse.responseDate || latestResponse.recordedByName) && (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                  {latestResponse.responseDate && (
                    <time
                      dir="ltr"
                      className="tabular-nums"
                      dateTime={latestResponse.responseDate}
                    >
                      {formatDateTime(latestResponse.responseDate)}
                    </time>
                  )}
                  {latestResponse.recordedByName && (
                    <span>سُجل بواسطة {latestResponse.recordedByName}</span>
                  )}
                </div>
              )}
              {latestResponse.comments && (
                <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
                  {latestResponse.comments}
                </p>
              )}
              {latestResponse.attachments.length > 0 && (
                <AttachmentList
                  attachments={latestResponse.attachments}
                  downloadingId={downloadingId}
                  onDownload={onDownload}
                />
              )}
            </section>
          )}

          {(current.attachments.length > 0 || canUploadCurrent) && (
            <section className="space-y-2 border-t pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-foreground">مرفقات النسخة</h3>
                {canUploadCurrent && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadingCurrent}
                    >
                      <UploadSimpleIcon aria-hidden="true" />
                      {uploadingCurrent ? 'جارٍ الرفع...' : 'رفع مرفق'}
                    </Button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept={ACCEPTED_ATTACHMENTS}
                      className="sr-only"
                      onChange={handleFileChange}
                      aria-label={`رفع مرفق للنسخة ${current.versionNumber}`}
                    />
                  </>
                )}
              </div>
              {current.attachments.length > 0 ? (
                <AttachmentList
                  attachments={current.attachments}
                  removableIds={removableIds}
                  downloadingId={downloadingId}
                  removingId={removingId}
                  onDownload={onDownload}
                  onRemove={onRemove}
                />
              ) : (
                <p className="text-xs text-muted-foreground">
                  المرفقات اختيارية؛ يمكنك رفع مستند إن رغبت.
                </p>
              )}
            </section>
          )}

          {oldVersions.length > 0 && (
            <Collapsible open={oldVersionsOpen} onOpenChange={setOldVersionsOpen}>
              <CollapsibleTrigger
                type="button"
                className="flex w-full items-center justify-between gap-2 border-t pt-3 text-start text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
              >
                <span>الإصدارات السابقة ({oldVersions.length})</span>
                <CaretDownIcon
                  aria-hidden="true"
                  className={`size-4 shrink-0 transition-transform ${oldVersionsOpen ? 'rotate-180' : ''}`}
                />
              </CollapsibleTrigger>
              <CollapsibleContent>
                <ol className="mt-3 space-y-3">
                  {oldVersions.map((version) => (
                    <li
                      key={version.id}
                      className="min-w-0 space-y-1.5 rounded-lg border bg-muted/20 p-3"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-medium text-foreground">
                          النسخة {version.versionNumber}
                        </span>
                        <StatusBadge status={version.workflowStatus} />
                        {version.reviewReason && (
                          <span className="text-xs text-muted-foreground">
                            {getReviewReasonLabel(version.reviewReason)}
                          </span>
                        )}
                      </div>
                      {version.changeNote && (
                        <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-muted-foreground">
                          {version.changeNote}
                        </p>
                      )}
                      {version.submittedNotes && (
                        <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-muted-foreground">
                          ملاحظات الإرسال للمراجعة: {version.submittedNotes}
                        </p>
                      )}
                      {version.reviewNotes && (
                        <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-muted-foreground">
                          ملاحظات المراجعة: {version.reviewNotes}
                        </p>
                      )}
                      {version.attachments.length > 0 && (
                        <AttachmentList
                          attachments={version.attachments}
                          downloadingId={downloadingId}
                          onDownload={onDownload}
                        />
                      )}
                    </li>
                  ))}
                </ol>
              </CollapsibleContent>
            </Collapsible>
          )}

          {historyResponses.length > 0 && (
            <Collapsible open={oldResponsesOpen} onOpenChange={setOldResponsesOpen}>
              <CollapsibleTrigger
                type="button"
                className="flex w-full items-center justify-between gap-2 border-t pt-3 text-start text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
              >
                <span>ردود العميل السابقة ({historyResponses.length})</span>
                <CaretDownIcon
                  aria-hidden="true"
                  className={`size-4 shrink-0 transition-transform ${oldResponsesOpen ? 'rotate-180' : ''}`}
                />
              </CollapsibleTrigger>
              <CollapsibleContent>
                <ol className="mt-3 space-y-3">
                  {historyResponses.map(({ response, roundSubmittedAt }) => (
                    <li
                      key={response.id}
                      className="min-w-0 space-y-1.5 rounded-lg border bg-muted/20 p-3"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-medium text-foreground">
                          النسخة {response.versionNumber}
                        </span>
                        <Badge variant="outline" className="font-normal">
                          {getClientResponseStatusLabel(response.status)}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
                        <time
                          dir="ltr"
                          className="tabular-nums"
                          dateTime={response.responseDate ?? roundSubmittedAt}
                        >
                          {formatDateTime(response.responseDate ?? roundSubmittedAt)}
                        </time>
                        {response.recordedByName && (
                          <span>سُجل بواسطة {response.recordedByName}</span>
                        )}
                      </div>
                      {response.comments && (
                        <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-muted-foreground">
                          {response.comments}
                        </p>
                      )}
                      {response.attachments.length > 0 && (
                        <AttachmentList
                          attachments={response.attachments}
                          downloadingId={downloadingId}
                          onDownload={onDownload}
                        />
                      )}
                    </li>
                  ))}
                </ol>
              </CollapsibleContent>
            </Collapsible>
          )}
        </div>
      )}
    </Card>
  )
}

function AttachmentList({
  attachments,
  removableIds,
  downloadingId,
  removingId,
  onDownload,
  onRemove,
}: {
  attachments: AttachmentDto[]
  removableIds?: Set<number>
  downloadingId: number | null
  removingId?: number | null
  onDownload: (attachment: AttachmentDto) => void
  onRemove?: (attachment: AttachmentDto) => void
}) {
  if (attachments.length === 0) return null

  return (
    <ul className="space-y-1.5">
      {attachments.map((attachment) => {
        const canRemove = removableIds?.has(attachment.id) && onRemove
        return (
          <li key={attachment.id} className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => onDownload(attachment)}
              disabled={downloadingId === attachment.id}
              className="inline-flex min-w-0 flex-1 items-center gap-1.5 rounded-sm text-start text-sm text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:opacity-60"
            >
              <DownloadSimpleIcon aria-hidden="true" className="size-4 shrink-0" />
              <span dir="ltr" className="min-w-0 break-all">
                {attachment.fileName}
              </span>
            </button>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
              {formatBytes(attachment.sizeBytes)}
            </span>
            {canRemove && (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`حذف المرفق ${attachment.fileName}`}
                title="حذف المرفق"
                onClick={() => onRemove(attachment)}
                disabled={removingId === attachment.id}
              >
                <TrashIcon aria-hidden="true" />
              </Button>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function FormError({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <p
      role="alert"
      className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
    >
      {message}
    </p>
  )
}

function CreateVersionDialog({
  requisitionId,
  partType,
  onClose,
  onUpdated,
}: {
  requisitionId: number
  partType: OfferPartType
  onClose: () => void
  onUpdated: (updated: RequisitionDto) => void
}) {
  const { toast } = useToast()
  const [changeNote, setChangeNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const label = getPartTypeLabel(partType)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const updated = await api.requisitions.parts.createVersion(
        requisitionId,
        partType,
        changeNote.trim() || null,
      )
      onUpdated(updated)
      onClose()
      toast({ title: 'تم إنشاء نسخة جديدة' })
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : 'تعذر إنشاء النسخة الجديدة.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !busy) onClose()
      }}
    >
      <DialogContent dir="rtl" className="max-w-md">
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              إنشاء نسخة جديدة — {label}
            </DialogTitle>
            <DialogDescription>
              ستُضاف نسخة مسودة جديدة للجزء {label} لتعديلها قبل إرسالها للمراجعة.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 overflow-y-auto px-6 pb-5">
            <div className="space-y-1.5">
              <Label htmlFor="create-version-note">ملاحظة التغيير (اختياري)</Label>
              <Textarea
                id="create-version-note"
                value={changeNote}
                onChange={(event) => setChangeNote(event.target.value)}
                placeholder="اذكر سبب إنشاء النسخة أو التعديلات المطلوبة"
                rows={3}
              />
            </div>
            <FormError message={error} />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
              إلغاء
            </Button>
            <Button type="submit" disabled={busy} aria-busy={busy}>
              {busy ? 'جارٍ الإنشاء...' : 'إنشاء النسخة'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function SubmitReviewDialog({
  requisitionId,
  partType,
  version,
  onClose,
  onUpdated,
}: {
  requisitionId: number
  partType: OfferPartType
  version: OfferPartVersionDto
  onClose: () => void
  onUpdated: (updated: RequisitionDto) => void
}) {
  const { toast } = useToast()
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const label = getPartTypeLabel(partType)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!notes.trim()) {
      setError('ملاحظات الإرسال للمراجعة مطلوبة.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const updated = await api.requisitions.parts.submitForReview(
        requisitionId,
        partType,
        version.id,
        notes.trim(),
      )
      onUpdated(updated)
      onClose()
      toast({ title: 'تم إرسال النسخة للمراجعة' })
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : 'تعذر إرسال النسخة للمراجعة.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !busy) onClose()
      }}
    >
      <DialogContent dir="rtl" className="max-w-md">
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              إرسال النسخة {version.versionNumber} للمراجعة — {label}
            </DialogTitle>
            <DialogDescription>
              أضف ملاحظاتك للمدير قبل إرسال المسودة الحالية للمراجعة.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 overflow-y-auto px-6 pb-5">
            <div className="space-y-1.5">
              <Label htmlFor="submit-review-notes">ملاحظات الإرسال للمراجعة</Label>
              <Textarea
                id="submit-review-notes"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="ملاحظات للمدير حول النسخة الحالية"
                rows={4}
                aria-invalid={Boolean(error)}
              />
            </div>
            <FormError message={error} />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
              إلغاء
            </Button>
            <Button type="submit" disabled={busy} aria-busy={busy}>
              {busy ? 'جارٍ الإرسال...' : 'إرسال للمراجعة'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function ReviewDialog({
  requisitionId,
  partType,
  version,
  mode,
  onClose,
  onUpdated,
}: {
  requisitionId: number
  partType: OfferPartType
  version: OfferPartVersionDto
  mode: 'in-review' | 'needs-review'
  onClose: () => void
  onUpdated: (updated: RequisitionDto) => void
}) {
  const { toast } = useToast()
  const label = getPartTypeLabel(partType)
  const options: { value: ReviewDialogAction; label: string }[] =
    mode === 'needs-review'
      ? [
          { value: 'confirm-unchanged', label: 'تأكيد بقاء العرض المالي دون تغيير' },
          { value: 'changes-required', label: 'طلب تعديلات' },
        ]
      : [
          { value: 'approve', label: 'اعتماد النسخة' },
          { value: 'changes-required', label: 'طلب تعديلات' },
        ]
  const [action, setAction] = useState<ReviewDialogAction>(options[0].value)
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!notes.trim()) {
      setError('ملاحظات المراجعة مطلوبة.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const updated = await api.requisitions.parts.review(
        requisitionId,
        partType,
        version.id,
        action,
        notes.trim(),
      )
      onUpdated(updated)
      onClose()
      toast({
        title:
          action === 'changes-required'
            ? 'تم طلب تعديلات على النسخة'
            : mode === 'needs-review'
              ? 'تم تأكيد بقاء العرض المالي دون تغيير'
              : 'تم اعتماد النسخة',
      })
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : 'تعذر تنفيذ إجراء المراجعة.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !busy) onClose()
      }}
    >
      <DialogContent dir="rtl" className="max-w-md">
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              {mode === 'needs-review'
                ? `مراجعة النسخة المالية ${version.versionNumber}`
                : `مراجعة النسخة ${version.versionNumber} — ${label}`}
            </DialogTitle>
            <DialogDescription>
              {mode === 'needs-review'
                ? 'اختر تأكيد بقاء العرض المالي دون تغيير أو طلب تعديلات عليه.'
                : 'اختر اعتماد النسخة أو طلب تعديلات عليها.'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 overflow-y-auto px-6 pb-5">
            <div className="space-y-1.5">
              <Label htmlFor="review-action">إجراء المراجعة</Label>
              <Select
                value={action}
                onValueChange={(value) => {
                  if (value) setAction(value as ReviewDialogAction)
                }}
              >
                <SelectTrigger id="review-action">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {options.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="review-notes">ملاحظات المراجعة</Label>
              <Textarea
                id="review-notes"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="ملاحظات المدير حول النسخة"
                rows={4}
                aria-invalid={Boolean(error)}
              />
            </div>
            <FormError message={error} />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
              إلغاء
            </Button>
            <Button type="submit" disabled={busy} aria-busy={busy}>
              {busy
                ? 'جارٍ الحفظ...'
                : action === 'changes-required'
                  ? 'طلب التعديلات'
                  : mode === 'needs-review'
                    ? 'تأكيد البقاء دون تغيير'
                    : 'اعتماد النسخة'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function SendDialog({
  requisitionId,
  detail,
  onClose,
  onUpdated,
}: {
  requisitionId: number
  detail: RequisitionDto
  onClose: () => void
  onUpdated: (updated: RequisitionDto) => void
}) {
  const { toast } = useToast()
  const sendOptions = getSendOptions(detail)
  const firstSend = sendOptions.firstSend
  const modeOptions: { value: 'Combined' | 'Split'; label: string }[] = firstSend
    ? [
        ...(sendOptions.combined
          ? [{ value: 'Combined' as const, label: 'عرض مجمّع (الفني + المالي)' }]
          : []),
        ...(sendOptions.split
          ? [{ value: 'Split' as const, label: 'عرض مقسّم (الفني فقط)' }]
          : []),
      ]
    : []
  const partOptions = firstSend ? [] : sendOptions.parts
  const [mode, setMode] = useState<'Combined' | 'Split'>(() => {
    if (sendOptions.combined) return 'Combined'
    return 'Split'
  })
  const [partType, setPartType] = useState<OfferPartType>(
    () => partOptions[0] ?? 'Technical',
  )
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!notes.trim()) {
      setError('ملاحظات الإرسال إلى العميل مطلوبة.')
      return
    }

    let selectedParts: OfferPartType[]
    if (firstSend) {
      if (mode === 'Combined') {
        if (!sendOptions.combined) {
          setError('الإرسال المجمّع غير متاح حالياً.')
          return
        }
        selectedParts = ['Technical', 'Financial']
      } else {
        if (!sendOptions.split) {
          setError('إرسال الجزء الفني فقط غير متاح حالياً.')
          return
        }
        selectedParts = ['Technical']
      }
    } else {
      if (!partOptions.includes(partType)) {
        setError('لا يوجد جزء صالح للإرسال حالياً.')
        return
      }
      selectedParts = [partType]
    }

    setBusy(true)
    setError(null)
    try {
      const updated = await api.requisitions.submitToClient(
        requisitionId,
        selectedParts,
        notes.trim(),
      )
      onUpdated(updated)
      onClose()
      toast({
        title: firstSend ? 'تم إرسال العرض إلى العميل' : 'تم إرسال الجزء إلى العميل',
      })
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : 'تعذر الإرسال إلى العميل.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !busy) onClose()
      }}
    >
      <DialogContent dir="rtl" className="max-w-md">
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">إرسال إلى العميل</DialogTitle>
            <DialogDescription>
              سيُسجَّل الإرسال كجولة جديدة بانتظار رد العميل.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 overflow-y-auto px-6 pb-5">
            {firstSend ? (
              <div className="space-y-1.5">
                <Label htmlFor="send-mode">طريقة الإرسال</Label>
                <Select
                  value={mode}
                  onValueChange={(value) => {
                    if (value) setMode(value as 'Combined' | 'Split')
                  }}
                >
                  <SelectTrigger id="send-mode">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectPopup>
                    {modeOptions.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  الإرسال الأول يحدد نوع العرض: مجمّع للجزأين أو مقسّم للفني فقط.
                </p>
              </div>
            ) : partOptions.length > 1 ? (
              <div className="space-y-1.5">
                <Label htmlFor="send-part">الجزء المُرسل</Label>
                <Select
                  value={partType}
                  onValueChange={(value) => {
                    if (value) setPartType(value as OfferPartType)
                  }}
                >
                  <SelectTrigger id="send-part">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectPopup>
                    {partOptions.map((option) => (
                      <SelectItem key={option} value={option}>
                        {getPartTypeLabel(option)}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </div>
            ) : partOptions.length === 1 ? (
              <div className="space-y-1.5">
                <Label>الجزء المُرسل</Label>
                <p className="rounded-lg border bg-muted/30 px-3 py-2 text-sm font-medium text-foreground">
                  {getPartTypeLabel(partOptions[0])}
                </p>
              </div>
            ) : (
              <FormError message="لا يوجد جزء صالح للإرسال حالياً." />
            )}

            <div className="space-y-1.5">
              <Label htmlFor="send-notes">ملاحظات الإرسال إلى العميل</Label>
              <Textarea
                id="send-notes"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="ملاحظات الإرسال"
                rows={4}
                aria-invalid={Boolean(error)}
              />
            </div>
            <FormError message={error} />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
              إلغاء
            </Button>
            <Button
              type="submit"
              disabled={busy || (!firstSend && partOptions.length === 0)}
              aria-busy={busy}
            >
              {busy ? 'جارٍ الإرسال...' : 'إرسال إلى العميل'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function RecordResponseDialog({
  requisitionId,
  response,
  onClose,
  onUpdated,
}: {
  requisitionId: number
  response: ClientPartResponseDto
  onClose: () => void
  onUpdated: (updated: RequisitionDto) => void
}) {
  const { toast } = useToast()
  const label = getPartTypeLabel(response.partType)
  const isFinancial = response.partType === 'Financial'
  const typeOptions: { value: ClientResponseType; label: string }[] = [
    { value: 'Approved', label: getClientResponseStatusLabel('Approved') },
    { value: 'ChangesRequested', label: getClientResponseStatusLabel('ChangesRequested') },
    ...(isFinancial
      ? [
          {
            value: 'DiscountRequested' as const,
            label: getClientResponseStatusLabel('DiscountRequested'),
          },
        ]
      : []),
    { value: 'Rejected', label: getClientResponseStatusLabel('Rejected') },
  ]
  const [responseType, setResponseType] = useState<ClientResponseType>('Approved')
  const [responseDate, setResponseDate] = useState(() => toDateTimeLocalValue())
  const [comments, setComments] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const maxDate = toDateTimeLocalValue()

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!responseDate) {
      setError('تاريخ ووقت رد العميل مطلوبان.')
      return
    }
    const parsedDate = new Date(responseDate)
    if (Number.isNaN(parsedDate.getTime())) {
      setError('تاريخ ووقت رد العميل غير صالحين.')
      return
    }
    if (parsedDate.getTime() > Date.now() + 5 * 60 * 1000) {
      setError('لا يمكن أن يكون تاريخ ووقت رد العميل في المستقبل.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const updated = await api.requisitions.recordClientResponse(
        requisitionId,
        response.id,
        responseType,
        parsedDate.toISOString(),
        comments.trim(),
      )
      onUpdated(updated)
      onClose()
      toast({
        title:
          responseType === 'Rejected'
            ? 'تم تسجيل رفض العميل وإلغاء الطلب'
            : 'تم تسجيل رد العميل',
      })
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : 'تعذر تسجيل رد العميل.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !busy) onClose()
      }}
    >
      <DialogContent dir="rtl" className="max-w-md">
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              تسجيل رد العميل — {label}
            </DialogTitle>
            <DialogDescription>
              سجّل رد العميل على النسخة {response.versionNumber} من {label}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 overflow-y-auto px-6 pb-5">
            {responseType === 'Rejected' && (
              <Alert variant="error">
                <WarningCircleIcon aria-hidden="true" />
                <AlertTitle>تأكيد الرفض</AlertTitle>
                <AlertDescription>
                  سيتم إلغاء الطلب وإغلاقه، ولن يمكن إنشاء نسخة جديدة بعده.
                </AlertDescription>
              </Alert>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="response-type">نوع رد العميل</Label>
              <Select
                value={responseType}
                onValueChange={(value) => {
                  if (value) setResponseType(value as ClientResponseType)
                }}
              >
                <SelectTrigger id="response-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {typeOptions.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="response-date">تاريخ ووقت الرد</Label>
              <Input
                id="response-date"
                type="datetime-local"
                dir="ltr"
                value={responseDate}
                max={maxDate}
                onChange={(event) => setResponseDate(event.target.value)}
                aria-invalid={Boolean(error)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="response-comments">ملاحظات العميل (اختياري)</Label>
              <Textarea
                id="response-comments"
                value={comments}
                onChange={(event) => setComments(event.target.value)}
                placeholder="ملاحظات أو تفاصيل رد العميل"
                rows={3}
              />
            </div>
            <FormError message={error} />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
              إلغاء
            </Button>
            <Button
              type="submit"
              variant={responseType === 'Rejected' ? 'destructive' : 'default'}
              disabled={busy}
              aria-busy={busy}
            >
              {busy
                ? responseType === 'Rejected'
                  ? 'جارٍ تأكيد الرفض...'
                  : 'جارٍ التسجيل...'
                : responseType === 'Rejected'
                  ? 'تأكيد الرفض وإلغاء الطلب'
                  : 'تسجيل الرد'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function CancelRequestDialog({
  requisitionId,
  onClose,
  onUpdated,
}: {
  requisitionId: number
  onClose: () => void
  onUpdated: (updated: RequisitionDto) => void
}) {
  const { toast } = useToast()
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleCancel = async () => {
    if (!notes.trim()) {
      setError('سبب الإلغاء مطلوب.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const updated = await api.requisitions.cancel(requisitionId, notes.trim())
      onUpdated(updated)
      onClose()
      toast({ title: 'تم إلغاء الطلب' })
    } catch (cancelError) {
      setError(
        cancelError instanceof Error ? cancelError.message : 'تعذر إلغاء الطلب.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <AlertDialog
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !busy) onClose()
      }}
    >
      <AlertDialogContent dir="rtl" className="max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-base font-bold">إلغاء الطلب</AlertDialogTitle>
          <AlertDialogDescription>
            سيتم إلغاء الطلب وإغلاقه واستبدال أي ردود عميل معلقة. لا يمكن التراجع عن
            هذا الإجراء.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="space-y-1.5 px-6 pb-4">
          <Label htmlFor="cancel-notes">سبب الإلغاء</Label>
          <Textarea
            id="cancel-notes"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="اذكر سبب إلغاء الطلب"
            rows={3}
            aria-invalid={Boolean(error)}
          />
          {error && (
            <div className="pt-1">
              <FormError message={error} />
            </div>
          )}
        </div>
        <AlertDialogFooter>
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
            تراجع
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={() => void handleCancel()}
            disabled={busy}
            aria-busy={busy}
          >
            {busy ? 'جارٍ الإلغاء...' : 'تأكيد إلغاء الطلب'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function DeleteRequestDialog({
  requisitionId,
  identifier,
  onClose,
}: {
  requisitionId: number
  identifier: string
  onClose: () => void
}) {
  const navigate = useNavigate()
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleDelete = async () => {
    setBusy(true)
    setError(null)
    try {
      await api.requisitions.remove(requisitionId)
      toast({ title: 'تم حذف الطلب' })
      navigate('/requisitions', { replace: true })
    } catch (deleteError) {
      setError(
        deleteError instanceof Error ? deleteError.message : 'تعذر حذف الطلب.',
      )
      setBusy(false)
    }
  }

  return (
    <AlertDialog
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !busy) onClose()
      }}
    >
      <AlertDialogContent dir="rtl" className="max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-base font-bold">تأكيد حذف الطلب</AlertDialogTitle>
          <AlertDialogDescription>
            هل أنت متأكد من حذف الطلب{' '}
            <span dir="ltr" className="font-semibold text-foreground">
              {identifier}
            </span>
            ؟ سيتم حذف جميع سجلاته ومرفقاته نهائياً.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error && (
          <div className="px-6 pb-4">
            <FormError message={error} />
          </div>
        )}
        <AlertDialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            تراجع
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={() => void handleDelete()}
            disabled={busy}
            aria-busy={busy}
          >
            {busy ? 'جارٍ الحذف...' : 'حذف الطلب'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
