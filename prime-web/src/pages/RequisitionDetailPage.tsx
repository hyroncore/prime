import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowRightIcon,
  CaretDownIcon,
  DownloadSimpleIcon,
  PencilSimpleIcon,
  PlusIcon,
  PrinterIcon,
  TrashIcon,
} from '@phosphor-icons/react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/StatusBadge'
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { useToast } from '@/hooks/use-toast'
import { useFileDropzone } from '@/hooks/useFileDropzone'
import { api } from '@/lib/api'
import {
  AUDIT_ACTION_META,
  formatBytes,
  formatDate,
  formatDateTime,
  getWorkflowStatusLabel,
  validateAttachment,
  WORKFLOW_STATUS_META,
} from '@/lib/format'
import type { AttachmentDto, ClientResponseRoundDto, ClientResponseStatus, RequisitionDto, WorkflowStatus } from '@/lib/types'
import { useAppStore } from '@/store'

const WORKFLOW_STAGES: WorkflowStatus[] = ['Draft', 'InReview', 'InProgress', 'SentToClient', 'Archived']
const CLIENT_RESPONSE_LABELS: Record<ClientResponseStatus, string> = {
  Pending: 'بانتظار رد العميل',
  Approved: 'موافقة',
  Rejected: 'رفض',
  ChangesRequested: 'طلب تغييرات',
}
const REVIEW_TYPE_LABELS = {
  InitialReview: 'المراجعة الأولية',
  ClientChangesReview: 'مراجعة تغييرات العميل',
  RevisedWorkReview: 'مراجعة العمل المعدل',
} as const

type ConfirmationAction = 'reject' | 'cancel'

interface ResponseDateTimeParts {
  date: string
  time: string
}

function getDefaultResponseDateTime(): ResponseDateTimeParts {
  const now = new Date()
  const year = String(now.getFullYear())
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  const hours = String(now.getHours()).padStart(2, '0')
  const minutes = String(now.getMinutes()).padStart(2, '0')
  return {
    date: `${year}-${month}-${day}`,
    time: `${hours}:${minutes}`,
  }
}

function parseResponseDateTime({ date, time }: ResponseDateTimeParts): string | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim())
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(time.trim())
  if (!dateMatch || !timeMatch) return null

  const year = Number(dateMatch[1])
  const month = Number(dateMatch[2])
  const day = Number(dateMatch[3])
  const hours = Number(timeMatch[1])
  const minutes = Number(timeMatch[2])
  if (month < 1 || month > 12 || day < 1 || day > 31 || hours > 23 || minutes > 59) {
    return null
  }

  const parsed = new Date(year, month - 1, day, hours, minutes, 0, 0)
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day ||
    parsed.getHours() !== hours ||
    parsed.getMinutes() !== minutes
  ) {
    return null
  }

  return parsed.toISOString()
}

function getNextRequiredAction(
  requisition: RequisitionDto,
  latestResponse: ClientResponseRoundDto | undefined,
  hasRequestedChanges: boolean,
) {
  if (requisition.requestStatus === 'Completed') return 'اكتمل الطلب ولا توجد إجراءات أخرى.'
  if (requisition.requestStatus === 'Cancelled') return 'أُلغي الطلب ولا توجد إجراءات أخرى.'

  switch (requisition.workflowStatus) {
    case 'Draft':
      return 'أكمل بيانات الطلب والمستندات، ثم أرسله إلى المدير للمراجعة الأولية.'
    case 'InReview':
      return requisition.reviewType
        ? `بانتظار قرار المدير — ${REVIEW_TYPE_LABELS[requisition.reviewType]}.`
        : 'بانتظار قرار المدير.'
    case 'InProgress':
      return hasRequestedChanges
        ? 'نفّذ التعديلات المطلوبة، ثم أرسل العمل المعدّل لمراجعة المدير.'
        : 'جهّز المستندات المطلوبة، ثم سجّل إرسالها إلى العميل.'
    case 'SentToClient':
      if (latestResponse?.status === 'Approved') return 'سجّل إكمال الطلب بعد استيفاء إجراءات الإغلاق.'
      if (latestResponse?.status === 'Rejected') return 'استكمل إجراء الإغلاق بعد تسجيل رفض العميل.'
      return 'الطلب بانتظار رد العميل؛ سجّل الرد يدوياً عند استلامه.'
    case 'Archived':
      return 'اكتمل الطلب وتمت أرشفته.'
  }
}

export function RequisitionDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const requisitionId = Number(id)

  const deleteRequisition = useAppStore((s) => s.deleteRequisition)
  const role = useAppStore((s) => s.user?.role)
  const currentUserId = useAppStore((s) => s.user?.id)

  const { toast } = useToast()

  const successToast = (title: string) =>
    toast({
      title,
      className:
        'border-green-200 bg-green-50 text-green-800 dark:border-green-900 dark:bg-green-950/60 dark:text-green-300',
    })

  const [detail, setDetail] = useState<RequisitionDto | null>(null)
  const [permissions, setPermissions] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [refreshError, setRefreshError] = useState<string | null>(null)
  const [notes, setNotes] = useState('')
  const [responseType, setResponseType] = useState<Exclude<ClientResponseStatus, 'Pending'>>('Approved')
  const [responseDate, setResponseDate] = useState<ResponseDateTimeParts>(() => getDefaultResponseDateTime())
  const [responseComments, setResponseComments] = useState('')
  const [responseFiles, setResponseFiles] = useState<File[]>([])
  const [responseAttachmentRoundId, setResponseAttachmentRoundId] = useState<number | null>(null)
  const [responseAttachmentError, setResponseAttachmentError] = useState<string | null>(null)
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const busy = busyAction !== null
  const [statusError, setStatusError] = useState<string | null>(null)
  const [confirmWorkflowAction, setConfirmWorkflowAction] = useState<ConfirmationAction | null>(null)
  const [confirmError, setConfirmError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const [attachmentsBusy, setAttachmentsBusy] = useState(false)
  const [attachmentErrors, setAttachmentErrors] = useState<string[]>([])
  const [confirmAttachmentDelete, setConfirmAttachmentDelete] = useState<AttachmentDto | null>(null)
  const [attachmentDeleting, setAttachmentDeleting] = useState(false)
  const [attachmentDeleteError, setAttachmentDeleteError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const responseFileInputRef = useRef<HTMLInputElement>(null)

  const load = useCallback(async (options?: { silent?: boolean }) => {
    const silent = options?.silent === true
    if (!Number.isFinite(requisitionId)) {
      if (silent) {
        setRefreshError('طلب غير صالح')
      } else {
        setLoadError('طلب غير صالح')
        setLoading(false)
      }
      return
    }

    if (silent) {
      setRefreshing(true)
      setRefreshError(null)
    } else {
      setLoading(true)
      setLoadError(null)
    }

    try {
      const data = await api.requisitions.detail(requisitionId)
      setDetail(data)
      setLoadError(null)
      setRefreshError(null)
    } catch (e) {
      const message = e instanceof Error ? e.message : 'تعذر تحميل بيانات الطلب'
      if (silent) {
        setRefreshError(message)
      } else {
        setLoadError(message)
      }
    } finally {
      if (silent) {
        setRefreshing(false)
      } else {
        setLoading(false)
      }
    }
  }, [requisitionId])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    let active = true
    api.permissions.myPermissions()
      .then((loadedPermissions) => {
        if (active) setPermissions(loadedPermissions)
      })
      .catch(() => {
        if (active) setPermissions([])
      })
    return () => {
      active = false
    }
  }, [])

  const uploadFiles = async (files: File[]) => {
    if (files.length === 0 || attachmentsBusy) return

    const errors: string[] = []
    const accepted: File[] = []
    for (const file of files) {
      const error = validateAttachment(file)
      if (error) errors.push(error)
      else accepted.push(file)
    }
    setAttachmentErrors(errors)
    if (accepted.length === 0) return

    setAttachmentsBusy(true)
    let failures = 0
    let firstUploadError: string | null = null
    for (const file of accepted) {
      try {
        await api.requisitions.attachments.upload(requisitionId, file)
      } catch (error) {
        failures += 1
        firstUploadError ??=
          error instanceof Error ? error.message : 'تعذر رفع أحد المرفقات'
      }
    }
    setAttachmentsBusy(false)
    if (failures > 0) {
      toast({
        title: `تعذر رفع ${failures} من المرفقات (${accepted.length})`,
        description: firstUploadError ?? undefined,
        variant: 'destructive',
      })
    } else {
      successToast('تم رفع المرفقات بنجاح')
    }
    await load({ silent: true })
  }

  const handleAttachmentFiles = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    void uploadFiles(files)
  }

  const dropzone = useFileDropzone((files) => void uploadFiles(files))

  const handleAttachmentDelete = async () => {
    if (!confirmAttachmentDelete) return
    setAttachmentDeleting(true)
    setAttachmentDeleteError(null)
    try {
      await api.requisitions.attachments.remove(confirmAttachmentDelete.id)
      setConfirmAttachmentDelete(null)
      successToast('تم حذف المرفق بنجاح')
      await load({ silent: true })
    } catch (e) {
      setAttachmentDeleteError(e instanceof Error ? e.message : 'حدث خطأ أثناء حذف المرفق')
    } finally {
      setAttachmentDeleting(false)
    }
  }

  const handleWorkflowRequest = async (
    action: (notes: string) => Promise<unknown>,
    successMessage: string,
    errorMessage: string,
    actionKey: string,
  ) => {
    if (!notes.trim()) {
      setStatusError('يرجى كتابة ملاحظات قبل تنفيذ الإجراء')
      return
    }
    setBusyAction(actionKey)
    setStatusError(null)
    try {
      await action(notes.trim())
      setNotes('')
      await load({ silent: true })
      successToast(successMessage)
    } catch (e) {
      setStatusError(e instanceof Error ? e.message : errorMessage)
    } finally {
      setBusyAction(null)
    }
  }

  const requestConfirmedAction = (action: ConfirmationAction) => {
    if (!notes.trim()) {
      setStatusError('يرجى كتابة ملاحظات قبل تنفيذ الإجراء')
      return
    }
    setStatusError(null)
    setConfirmError(null)
    setConfirmWorkflowAction(action)
  }

  const closeWorkflowConfirmation = () => {
    if (busy) return
    setConfirmWorkflowAction(null)
    setConfirmError(null)
  }

  const handleConfirmWorkflowAction = async () => {
    if (!confirmWorkflowAction) return
    const action = confirmWorkflowAction
    const trimmedNotes = notes.trim()
    if (!trimmedNotes) {
      setConfirmError('يرجى كتابة ملاحظات قبل تنفيذ الإجراء')
      return
    }

    setBusyAction(`confirm-${action}`)
    setConfirmError(null)
    setStatusError(null)
    try {
      if (action === 'reject') {
        await api.requisitions.workflow.review(requisitionId, 'reject', trimmedNotes)
      } else {
        await api.requisitions.cancel(requisitionId, trimmedNotes)
      }
      setNotes('')
      await load({ silent: true })
      setConfirmWorkflowAction(null)
      setConfirmError(null)
      successToast(action === 'reject' ? 'تم رفض الطلب وإلغاؤه' : 'تم إلغاء الطلب')
    } catch (e) {
      setConfirmError(
        e instanceof Error
          ? e.message
          : action === 'reject'
            ? 'تعذر رفض الطلب'
            : 'تعذر إلغاء الطلب',
      )
    } finally {
      setBusyAction(null)
    }
  }

  const handleDelete = async () => {
    setDeleting(true)
    setDeleteError(null)
    try {
      await deleteRequisition(requisitionId)
      successToast('تم حذف الطلب بنجاح')
      navigate('/requisitions', { replace: true })
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : 'حدث خطأ أثناء الحذف')
    } finally {
      setDeleting(false)
    }
  }

  const uploadResponseAttachments = async (roundId: number, files: File[]) => {
    const failedFiles: File[] = []
    const errors: string[] = []
    for (const file of files) {
      const validationError = validateAttachment(file)
      if (validationError) {
        failedFiles.push(file)
        errors.push(`${file.name}: ${validationError}`)
        continue
      }
      try {
        await api.requisitions.attachments.upload(requisitionId, file, roundId)
      } catch (error) {
        failedFiles.push(file)
        errors.push(`${file.name}: ${error instanceof Error ? error.message : 'تعذر رفع الملف'}`)
      }
    }
    setResponseFiles(failedFiles)
    setResponseAttachmentRoundId(failedFiles.length > 0 ? roundId : null)
    setResponseAttachmentError(errors.length > 0 ? errors.join('، ') : null)
    return failedFiles.length === 0
  }

  const handleRecordClientResponse = async () => {
    if (!responseDate.date.trim() || !responseDate.time.trim()) {
      setStatusError('يرجى تحديد تاريخ ووقت استلام رد العميل')
      return
    }
    const responseDateIso = parseResponseDateTime(responseDate)
    if (!responseDateIso) {
      setStatusError('صيغة التاريخ أو الوقت غير صحيحة. استخدم التاريخ بصيغة سنة-شهر-يوم والوقت بنظام 24 ساعة.')
      return
    }

    setBusyAction('record-response')
    setStatusError(null)
    setResponseAttachmentError(null)
    try {
      const updated = await api.requisitions.recordClientResponse(
        requisitionId,
        responseType,
        responseDateIso,
        responseComments.trim(),
      )
      const responseRound = updated.clientResponses
        ?.filter((round) => round.recordedById === currentUserId && round.status === responseType)
        ?.slice()
        .sort((a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt))[0]
      if (responseFiles.length > 0) {
        if (responseRound) {
          setResponseAttachmentRoundId(responseRound.id)
          await uploadResponseAttachments(responseRound.id, responseFiles)
        } else {
          setResponseAttachmentError('تم تسجيل الرد، لكن تعذر تحديد جولته لإرفاق الملفات.')
          setStatusError('تعذر ربط المرفقات بجولة رد العميل. أعد تحميل الطلب وتحقق من سجل الردود.')
        }
      } else {
        setResponseFiles([])
      }
      setResponseComments('')
      await load({ silent: true })
      successToast('تم تسجيل رد العميل')
    } catch (e) {
      setStatusError(e instanceof Error ? e.message : 'تعذر تسجيل رد العميل')
      await load({ silent: true })
    } finally {
      setBusyAction(null)
    }
  }

  const retryResponseAttachments = async (roundId: number) => {
    setBusyAction('retry-response-attachments')
    try {
      const succeeded = await uploadResponseAttachments(roundId, responseFiles)
      await load({ silent: true })
      if (succeeded) successToast('تم رفع مرفقات الرد بنجاح')
    } finally {
      setBusyAction(null)
    }
  }

  const handleResponseFileSelect = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? [])
    if (files.length > 0) setResponseFiles(files)
    event.target.value = ''
  }

  const removeResponseFile = (index: number) => {
    setResponseFiles((files) => files.filter((_, fileIndex) => fileIndex !== index))
  }

  if (loading) {
    return (
      <div dir="rtl" className="mx-auto w-full max-w-screen-xl space-y-6">
        <PageBreadcrumb />
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-2">
            <Skeleton className="h-8 w-44 rounded-lg" />
            <Skeleton className="h-6 w-72 max-w-full rounded-lg" />
            <Skeleton className="h-4 w-48 rounded" />
            <Skeleton className="h-4 w-56 rounded" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-8 w-20 rounded-lg" />
            <Skeleton className="h-8 w-20 rounded-lg" />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
          <div className="min-w-0 lg:col-start-2 lg:row-start-1">
            <Card>
              <div className="space-y-4 p-5 sm:p-6">
                <Skeleton className="h-5 w-28 rounded" />
                <Skeleton className="h-2 w-full rounded-full" />
                <Skeleton className="h-4 w-48 rounded" />
                <Skeleton className="h-20 w-full rounded-lg" />
              </div>
            </Card>
          </div>
          <div className="min-w-0 space-y-8 lg:col-start-1 lg:row-start-1">
            <div className="space-y-4">
              <Skeleton className="h-5 w-28 rounded" />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {Array.from({ length: 6 }).map((_, index) => (
                  <div key={index} className="space-y-2">
                    <Skeleton className="h-4 w-24 rounded" />
                    <Skeleton className="h-5 w-36 rounded" />
                  </div>
                ))}
              </div>
            </div>
            <div className="space-y-4 border-t pt-6">
              <Skeleton className="h-5 w-24 rounded" />
              <Skeleton className="h-20 w-full rounded-lg" />
            </div>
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
            <h1 className="text-lg font-semibold">{loadError ?? 'الطلب غير موجود'}</h1>
            <p className="text-sm text-muted-foreground">
              قد يكون الطلب محذوفاً أو أن الرابط غير صحيح
            </p>
            {loadError && (
              <Button
                type="button"
                variant="outline"
                onClick={() => void load()}
              >
                إعادة المحاولة
              </Button>
            )}
          </div>
        </Card>
      </div>
    )
  }

  const isOwner = detail.createdById === currentUserId
  const isResponsibleManager = detail.responsibleManagerId === currentUserId
  const isActive = detail.requestStatus === 'Active'
  const isManagerReviewer = role === 'Manager' && (isResponsibleManager || isOwner)
  const clientResponseRounds = detail.clientResponses ?? []
  const auditLogs = detail.auditLogs ?? []
  const requisitionAttachments = (detail.attachments ?? []).filter(
    (attachment) => attachment.clientResponseRoundId == null,
  )
  const latestResponse = clientResponseRounds
    .slice()
    .sort((a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt))[0]
  const hasRequestedChanges =
    latestResponse?.status === 'ChangesRequested' ||
    auditLogs.some((log) => log.action === 'ReviewChangesRequired')
  const canSubmitAsOwner = (role === 'User' || role === 'Manager') && isOwner
  const canSubmitInitialReview = canSubmitAsOwner && isActive && detail.workflowStatus === 'Draft'
  const canReview = isManagerReviewer && isActive && detail.workflowStatus === 'InReview'
  const canSubmitToClient =
    canSubmitAsOwner && isActive && detail.workflowStatus === 'InProgress' &&
    clientResponseRounds.length === 0 && !hasRequestedChanges
  const canSubmitRevisedWork =
    canSubmitAsOwner && isActive && detail.workflowStatus === 'InProgress' &&
    hasRequestedChanges
  const canRecordResponse =
    canSubmitAsOwner && isActive && detail.workflowStatus === 'SentToClient' &&
    latestResponse?.status === 'Pending'
  const canComplete =
    canSubmitAsOwner && isActive && detail.workflowStatus === 'SentToClient' &&
    (latestResponse?.status === 'Approved' || latestResponse?.status === 'Rejected')
  const canCancel = role === 'Manager' && isResponsibleManager && isActive
  const canEdit =
    permissions.includes('req:edit') &&
    (isOwner || (role === 'Manager' && isResponsibleManager)) &&
    isActive &&
    (detail.workflowStatus === 'Draft' || detail.workflowStatus === 'InProgress')
  const canDelete =
    permissions.includes('req:delete') &&
    (isOwner || (role === 'Manager' && isResponsibleManager)) &&
    isActive &&
    detail.workflowStatus === 'Draft'
  const hasWorkflowAction =
    canSubmitInitialReview || canReview || canSubmitToClient || canSubmitRevisedWork ||
    canRecordResponse || canComplete || canCancel
  const hasActionAboveCancel =
    canSubmitInitialReview || canReview || canSubmitToClient || canSubmitRevisedWork ||
    canRecordResponse || canComplete
  const hasNotesAction =
    canSubmitInitialReview || canReview || canSubmitToClient || canSubmitRevisedWork ||
    canComplete || canCancel
  const nextAction = getNextRequiredAction(detail, latestResponse, hasRequestedChanges)
  const isTerminalRequest = !isActive
  const confirmIsReject = confirmWorkflowAction === 'reject'
  const confirmLabel = confirmIsReject ? 'رفض الطلب' : 'إلغاء الطلب'
  const confirmTitle = confirmIsReject ? 'تأكيد رفض الطلب' : 'تأكيد إلغاء الطلب'

  return (
    <div dir="rtl" className="mx-auto w-full max-w-screen-xl space-y-6">
      <header className="space-y-4">
        <PageBreadcrumb />
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-3">
              <h1 dir="ltr" className="text-2xl font-semibold tabular-nums text-foreground">
                {detail.identifier}
              </h1>
              <StatusBadge status={detail.requestStatus} />
            </div>
            <p className="break-words text-lg font-semibold leading-snug text-foreground">
              {detail.title}
            </p>
            <div className="space-y-0.5 text-sm">
              <p className="break-words font-medium text-foreground">{detail.clientName}</p>
              <p className="break-words text-muted-foreground">الجهة: {detail.clientCompanyName}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1 sm:justify-end">
            <Button
              type="button"
              variant="ghost"
              onClick={() => navigate(`/requisitions/${detail.id}/print`)}
            >
              <PrinterIcon aria-hidden="true" />
              طباعة
            </Button>
            {canEdit && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => navigate(`/requisitions/${detail.id}/edit`)}
              >
                <PencilSimpleIcon aria-hidden="true" />
                تعديل
              </Button>
            )}
            {canDelete && (
              <Button
                type="button"
                variant="ghost"
                className="text-destructive hover:text-destructive"
                aria-haspopup="dialog"
                onClick={() => {
                  setDeleteError(null)
                  setConfirmDelete(true)
                }}
              >
                <TrashIcon aria-hidden="true" />
                حذف الطلب
              </Button>
            )}
          </div>
        </div>
      </header>

      {refreshError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          <span className="min-w-0 break-words">تعذر تحديث بيانات الطلب: {refreshError}</span>
          <Button
            type="button"
            variant="outline"
            onClick={() => void load({ silent: true })}
            loading={refreshing}
            disabled={refreshing}
          >
            إعادة المحاولة
          </Button>
        </div>
      )}

      <div
        className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start"
        aria-busy={refreshing || undefined}
      >
        <aside className="min-w-0 lg:sticky lg:top-6 lg:col-start-2 lg:row-start-1" aria-label="إجراء الطلب">
          <Card className="min-w-0">
            <div className="space-y-5 p-5 sm:p-6">
              <h2 id="action-panel-heading" className="text-base font-semibold text-foreground">
                إجراء الطلب
              </h2>

              {isTerminalRequest ? (
                <p className="text-sm leading-relaxed text-muted-foreground">{nextAction}</p>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-sm text-muted-foreground">المرحلة الحالية</span>
                    <span className="text-sm font-semibold text-foreground">
                      {WORKFLOW_STATUS_META[detail.workflowStatus].label}
                    </span>
                  </div>
                  <StageRail status={detail.workflowStatus} />
                  {detail.workflowStatus === 'InReview' && detail.reviewType && (
                    <p className="text-sm text-muted-foreground">
                      نوع المراجعة: {REVIEW_TYPE_LABELS[detail.reviewType]}
                    </p>
                  )}
                  <div className="space-y-1 border-t pt-3">
                    <h3 className="text-sm font-medium text-foreground">الإجراء التالي</h3>
                    <p className="text-sm leading-relaxed text-muted-foreground">{nextAction}</p>
                  </div>
                </div>
              )}

              {hasWorkflowAction && (
                <div className="min-w-0 space-y-4 border-t pt-4">
                  {hasNotesAction && (
                    <div className="min-w-0 space-y-1.5">
                      <Label htmlFor="status-change-notes">ملاحظات الإجراء</Label>
                      <Textarea
                        id="status-change-notes"
                        value={notes}
                        onChange={(event) => setNotes(event.target.value)}
                        placeholder="أضف ملاحظات موجزة للإجراء"
                        disabled={busy}
                        aria-required="true"
                        aria-invalid={Boolean(statusError)}
                        aria-describedby={statusError ? 'status-change-error' : undefined}
                        rows={4}
                      />
                    </div>
                  )}

                  {canRecordResponse && (
                    <div className="min-w-0 space-y-3">
                      <div className="min-w-0 space-y-1.5">
                        <Label htmlFor="client-response-type">رد العميل</Label>
                        <Select
                          value={responseType}
                          onValueChange={(value) => setResponseType(value as Exclude<ClientResponseStatus, 'Pending'>)}
                          disabled={busy}
                          itemToStringLabel={(value) => ({
                            Approved: 'موافقة',
                            Rejected: 'رفض',
                            ChangesRequested: 'طلب تغييرات',
                          })[value] ?? String(value ?? '')}
                        >
                          <SelectTrigger id="client-response-type" className="w-full min-w-0">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectPopup>
                            <SelectItem value="Approved">موافقة</SelectItem>
                            <SelectItem value="Rejected">رفض</SelectItem>
                            <SelectItem value="ChangesRequested">طلب تغييرات</SelectItem>
                          </SelectPopup>
                        </Select>
                      </div>

                      <div className="grid min-w-0 grid-cols-1 gap-3">
                        <div className="min-w-0 space-y-1.5">
                          <Label htmlFor="client-response-date">تاريخ استلام الرد</Label>
                          <Input
                            id="client-response-date"
                            type="text"
                            inputMode="numeric"
                            dir="ltr"
                            autoComplete="off"
                            maxLength={10}
                            placeholder="2026-12-28"
                            value={responseDate.date}
                            onChange={(event) => setResponseDate((current) => ({ ...current, date: event.target.value }))}
                            disabled={busy}
                            aria-invalid={Boolean(statusError)}
                            aria-describedby={statusError ? 'status-change-error' : 'client-response-datetime-hint'}
                            className="tabular-nums"
                          />
                        </div>

                        <div className="min-w-0 space-y-1.5">
                          <Label htmlFor="client-response-time">وقت استلام الرد</Label>
                          <Input
                            id="client-response-time"
                            type="text"
                            inputMode="numeric"
                            dir="ltr"
                            autoComplete="off"
                            maxLength={5}
                            placeholder="14:30"
                            value={responseDate.time}
                            onChange={(event) => setResponseDate((current) => ({ ...current, time: event.target.value }))}
                            disabled={busy}
                            aria-invalid={Boolean(statusError)}
                            aria-describedby={statusError ? 'status-change-error' : 'client-response-datetime-hint'}
                            className="tabular-nums"
                          />
                        </div>
                      </div>

                      <p id="client-response-datetime-hint" className="text-xs leading-relaxed text-muted-foreground">
                        التاريخ بصيغة سنة-شهر-يوم والوقت بنظام 24 ساعة.
                      </p>

                      <div className="min-w-0 space-y-1.5">
                        <Label htmlFor="client-response-comments">تعليقات العميل</Label>
                        <Textarea
                          id="client-response-comments"
                          value={responseComments}
                          onChange={(event) => setResponseComments(event.target.value)}
                          disabled={busy}
                          rows={3}
                        />
                      </div>

                      <div className="min-w-0 space-y-2">
                        <Label htmlFor="client-response-files">مرفقات الرد (اختياري)</Label>
                        <Input
                          ref={responseFileInputRef}
                          id="client-response-files"
                          type="file"
                          multiple
                          hidden
                          className="hidden"
                          aria-label="اختيار ملفات لإرفاقها برد العميل"
                          onChange={handleResponseFileSelect}
                          disabled={busy}
                        />
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => responseFileInputRef.current?.click()}
                            disabled={busy}
                          >
                            <PlusIcon aria-hidden="true" />
                            {responseFiles.length > 0 ? 'تغيير الملفات' : 'اختيار ملفات'}
                          </Button>
                          {responseFiles.length === 0 && (
                            <span className="text-xs text-muted-foreground">لم يتم اختيار ملفات</span>
                          )}
                        </div>
                        {responseFiles.length > 0 && (
                          <ul className="min-w-0 space-y-1.5">
                            {responseFiles.map((file, index) => (
                              <li
                                key={`${file.name}-${index}`}
                                className="flex min-w-0 items-center gap-2 rounded-lg border border-border bg-muted/30 px-2.5 py-1.5"
                              >
                                <span dir="ltr" className="min-w-0 flex-1 truncate text-start text-sm text-foreground">
                                  {file.name}
                                </span>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  onClick={() => removeResponseFile(index)}
                                  disabled={busy}
                                >
                                  إزالة
                                </Button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  )}

                  {statusError && (
                    <p
                      id="status-change-error"
                      role="alert"
                      className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
                    >
                      {statusError}
                    </p>
                  )}

                  <div className="flex flex-col gap-2">
                    {canSubmitInitialReview && (
                      <Button
                        type="button"
                        className="w-full"
                        onClick={() => void handleWorkflowRequest(
                          (message) => api.requisitions.submitForReview(requisitionId, message),
                          'تم إرسال الطلب للمراجعة الأولية',
                          'تعذر إرسال الطلب للمراجعة',
                          'submit-initial',
                        )}
                        disabled={busy}
                        loading={busyAction === 'submit-initial'}
                      >
                        إرسال للمراجعة
                      </Button>
                    )}

                    {canReview && (
                      <>
                        <Button
                          type="button"
                          className="w-full"
                          onClick={() => void handleWorkflowRequest(
                            (message) => api.requisitions.workflow.review(requisitionId, 'approve', message),
                            'تم اعتماد المراجعة',
                            'تعذر اعتماد المراجعة',
                            'review-approve',
                          )}
                          disabled={busy}
                          loading={busyAction === 'review-approve'}
                        >
                          موافقة
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          className="w-full"
                          onClick={() => void handleWorkflowRequest(
                            (message) => api.requisitions.workflow.review(requisitionId, 'changes-required', message),
                            'تم إرسال الطلب للتعديل',
                            'تعذر طلب التعديلات',
                            'review-changes',
                          )}
                          disabled={busy}
                          loading={busyAction === 'review-changes'}
                        >
                          طلب تعديلات
                        </Button>
                        <Button
                          type="button"
                          variant="destructive-outline"
                          className="w-full"
                          aria-haspopup="dialog"
                          onClick={() => requestConfirmedAction('reject')}
                          disabled={busy}
                        >
                          رفض الطلب
                        </Button>
                      </>
                    )}

                    {canSubmitToClient && (
                      <Button
                        type="button"
                        className="w-full"
                        onClick={() => void handleWorkflowRequest(
                          (message) => api.requisitions.submitToClient(requisitionId, message),
                          'تم تسجيل إرسال الطلب إلى العميل',
                          'تعذر إرسال الطلب إلى العميل',
                          'submit-client',
                        )}
                        disabled={busy}
                        loading={busyAction === 'submit-client'}
                      >
                        تسجيل الإرسال للعميل
                      </Button>
                    )}

                    {canSubmitRevisedWork && (
                      <Button
                        type="button"
                        className="w-full"
                        onClick={() => void handleWorkflowRequest(
                          (message) => api.requisitions.submitRevisedWork(requisitionId, message),
                          'تم إرسال العمل المعدل للمراجعة',
                          'تعذر إرسال العمل للمراجعة',
                          'submit-revised',
                        )}
                        disabled={busy}
                        loading={busyAction === 'submit-revised'}
                      >
                        إرسال العمل المعدل للمراجعة
                      </Button>
                    )}

                    {canRecordResponse && (
                      <Button
                        type="button"
                        className="w-full"
                        onClick={() => void handleRecordClientResponse()}
                        disabled={busy}
                        loading={busyAction === 'record-response'}
                      >
                        تسجيل رد العميل
                      </Button>
                    )}

                    {canComplete && (
                      <Button
                        type="button"
                        className="w-full"
                        onClick={() => void handleWorkflowRequest(
                          (message) => api.requisitions.complete(requisitionId, message),
                          'تم إكمال الطلب',
                          'تعذر إكمال الطلب',
                          'complete',
                        )}
                        disabled={busy}
                        loading={busyAction === 'complete'}
                      >
                        إكمال الطلب
                      </Button>
                    )}

                    {canCancel && (
                      <div className={hasActionAboveCancel ? 'border-t pt-4' : undefined}>
                        <Button
                          type="button"
                          variant="destructive-outline"
                          className="w-full"
                          aria-haspopup="dialog"
                          onClick={() => requestConfirmedAction('cancel')}
                          disabled={busy}
                        >
                          إلغاء الطلب
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </Card>
        </aside>

        <main className="min-w-0 space-y-8 lg:col-start-1 lg:row-start-1">
          <section aria-labelledby="details-heading" className="min-w-0 space-y-4">
            <h2 id="details-heading" className="text-base font-semibold text-foreground">
              تفاصيل الطلب
            </h2>
            <dl className="grid grid-cols-1 gap-x-10 gap-y-3 sm:grid-cols-2">
              <DetailField label="المرجع الخارجي" value={detail.externalRef} ltr />
              <DetailField label="القسم" value={`${detail.sectorCode} - ${detail.sectorName}`} />
              <DetailField label="تاريخ الاستلام" value={formatDate(detail.receivedAt)} numeric />
              <DetailField label="تاريخ الاستحقاق" value={formatDate(detail.dueDate)} numeric />
              <DetailField label="الموظف المسؤول" value={detail.assignedEmployeeName ?? '—'} />
              <DetailField label="تاريخ الإنشاء" value={formatDate(detail.createdAt)} numeric />
              <DetailField label="آخر تحديث" value={formatDate(detail.updatedAt ?? detail.createdAt)} numeric />
            </dl>
            {detail.clientNotes && (
              <div className="space-y-1.5 border-t pt-4">
                <h3 className="text-sm font-medium text-foreground">ملاحظات العميل</h3>
                <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">
                  {detail.clientNotes}
                </p>
              </div>
            )}
          </section>

          <section id="attachments" aria-labelledby="attachments-heading" className="min-w-0 space-y-4 border-t pt-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="attachments-heading" className="text-base font-semibold text-foreground">
                المرفقات
              </h2>
              <Input
                ref={fileInputRef}
                type="file"
                multiple
                hidden
                className="hidden"
                aria-label="اختيار ملفات لإرفاقها بالطلب"
                onChange={handleAttachmentFiles}
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => fileInputRef.current?.click()}
                disabled={attachmentsBusy}
                loading={attachmentsBusy}
              >
                <PlusIcon aria-hidden="true" />
                إضافة ملفات
              </Button>
            </div>

            <div
              {...dropzone.handlers}
              aria-busy={attachmentsBusy || undefined}
              className={`min-w-0 rounded-xl border border-dashed p-4 transition-colors ${
                dropzone.isDragOver ? 'border-primary bg-primary/5' : 'border-border'
              }`}
            >
              <p className="mb-4 text-sm text-muted-foreground">
                اسحب الملفات وأفلتها هنا أو استخدم زر «إضافة ملفات».
              </p>

              {attachmentErrors.length > 0 && (
                <ul role="alert" className="mb-4 space-y-2">
                  {attachmentErrors.map((error, index) => (
                    <li
                      key={index}
                      className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
                    >
                      {error}
                    </li>
                  ))}
                </ul>
              )}

              {requisitionAttachments.length > 0 ? (
                <>
                  <ul className="divide-y divide-border">
                    {requisitionAttachments.map((attachment) => (
                      <li key={attachment.id} className="flex min-w-0 flex-wrap items-center gap-2 py-3">
                        <a
                          href={api.attachments.downloadUrl(attachment.id)}
                          dir="ltr"
                          className="min-w-0 flex-1 rounded-sm text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
                        >
                          <span className="block truncate text-sm font-medium text-foreground hover:text-primary">
                            {attachment.fileName}
                          </span>
                          <span className="mt-0.5 block text-xs text-muted-foreground tabular-nums">
                            {formatBytes(attachment.sizeBytes)}، {formatDate(attachment.uploadedAt)}
                          </span>
                        </a>
                        <a
                          href={api.attachments.downloadUrl(attachment.id)}
                          aria-label={`تحميل ${attachment.fileName}`}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-primary hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
                        >
                          <DownloadSimpleIcon aria-hidden="true" className="size-4" />
                          تحميل
                        </a>
                        {canEdit && (
                          <Button
                            type="button"
                            variant="ghost"
                            className="text-destructive hover:text-destructive"
                            aria-haspopup="dialog"
                            onClick={() => {
                              setAttachmentDeleteError(null)
                              setConfirmAttachmentDelete(attachment)
                            }}
                          >
                            <TrashIcon aria-hidden="true" />
                            حذف
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-3 border-t pt-3 text-xs text-muted-foreground tabular-nums">
                    إجمالي {requisitionAttachments.length} مرفق،{' '}
                    {formatBytes(
                      requisitionAttachments.reduce((sum, attachment) => sum + attachment.sizeBytes, 0),
                    )}
                  </p>
                </>
              ) : (
                <p className="rounded-lg border border-dashed border-border bg-muted/30 px-3 py-8 text-center text-sm text-muted-foreground">
                  لا توجد مرفقات لهذا الطلب
                </p>
              )}
            </div>
          </section>

          {clientResponseRounds.length > 0 && (
            <section
              id="client-response-history"
              aria-labelledby="responses-heading"
              className="min-w-0 space-y-4 border-t pt-6"
            >
              <h2 id="responses-heading" className="text-base font-semibold text-foreground">
                ردود العميل
              </h2>

              {responseAttachmentRoundId === null && responseFiles.length > 0 && responseAttachmentError && (
                <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                  {responseAttachmentError}
                </p>
              )}

              <div className="min-w-0 space-y-5">
                {[...clientResponseRounds]
                  .sort((a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt))
                  .map((response, index) => (
                    <article key={response.id} className={index > 0 ? 'border-t pt-5' : undefined}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-foreground">
                          الجولة {clientResponseRounds.length - index}: {CLIENT_RESPONSE_LABELS[response.status]}
                        </h3>
                        <time
                          className="text-xs text-muted-foreground tabular-nums"
                          dateTime={response.responseDate ?? response.submittedAt}
                        >
                          {response.responseDate
                            ? formatDateTime(response.responseDate)
                            : `أُرسل ${formatDateTime(response.submittedAt)}`}
                        </time>
                      </div>
                      {response.comments && (
                        <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">
                          {response.comments}
                        </p>
                      )}
                      {response.recordedByName && response.responseDate && (
                        <p className="mt-2 text-xs text-muted-foreground">
                          سُجل يدوياً بواسطة {response.recordedByName}
                        </p>
                      )}
                      {response.attachments.length > 0 && (
                        <ul className="mt-3 min-w-0 space-y-2">
                          {response.attachments.map((attachment) => (
                            <li key={attachment.id} className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
                              <a
                                href={api.attachments.downloadUrl(attachment.id)}
                                dir="ltr"
                                className="min-w-0 break-all rounded-sm text-sm text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
                              >
                                {attachment.fileName}
                              </a>
                              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                                {formatBytes(attachment.sizeBytes)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {canSubmitAsOwner && responseAttachmentRoundId === response.id && responseFiles.length > 0 && (
                        <div role="alert" className="mt-4 space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                          <p className="text-sm text-destructive">
                            تم تسجيل الرد، لكن تعذر رفع بعض المرفقات. يمكنك إعادة المحاولة دون تسجيل الرد مرة أخرى.
                          </p>
                          {responseAttachmentError && (
                            <p className="break-words text-xs text-muted-foreground">{responseAttachmentError}</p>
                          )}
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => void retryResponseAttachments(response.id)}
                            disabled={busy}
                            loading={busyAction === 'retry-response-attachments'}
                          >
                            إعادة رفع المرفقات ({responseFiles.length})
                          </Button>
                        </div>
                      )}
                    </article>
                  ))}
              </div>
            </section>
          )}

          <section aria-labelledby="audit-heading" className="min-w-0 border-t pt-6">
            <details className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-lg py-1 text-base font-semibold text-foreground outline-none marker:hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background [&::-webkit-details-marker]:hidden">
                <span id="audit-heading" className="flex items-baseline gap-2">
                  سجل التدقيق
                  <span className="text-xs font-normal text-muted-foreground tabular-nums">
                    ({auditLogs.length})
                  </span>
                </span>
                <CaretDownIcon
                  aria-hidden="true"
                  className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                />
              </summary>
              <div className="pt-4">
                {auditLogs.length > 0 ? (
                  <ol className="space-y-5">
                    {auditLogs.map((log) => {
                      const actionMeta = AUDIT_ACTION_META[log.action] ?? {
                        label: log.action,
                        tone: 'bg-muted text-muted-foreground border-border',
                      }
                      const transition = log.statusFrom && log.statusTo
                        ? `من ${getWorkflowStatusLabel(log.statusFrom)} إلى ${getWorkflowStatusLabel(log.statusTo)}`
                        : log.statusFrom
                          ? `من ${getWorkflowStatusLabel(log.statusFrom)}`
                          : log.statusTo
                            ? `إلى ${getWorkflowStatusLabel(log.statusTo)}`
                            : null
                      return (
                        <li key={log.id} className="relative border-s border-border ps-4 last:border-transparent">
                          <span
                            aria-hidden="true"
                            className={`absolute start-[-4px] top-1.5 h-2 w-2 rounded-full border ${actionMeta.tone}`}
                          />
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm font-medium text-foreground">{actionMeta.label}</p>
                            <time dateTime={log.createdAt} className="text-xs text-muted-foreground tabular-nums">
                              {formatDateTime(log.createdAt)}
                            </time>
                          </div>
                          {transition && (
                            <p className="mt-1 text-sm text-muted-foreground">{transition}</p>
                          )}
                          {log.actorDisplayName && (
                            <p className="mt-1 text-xs text-muted-foreground">بواسطة {log.actorDisplayName}</p>
                          )}
                          {log.notes && (
                            <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">
                              {log.notes}
                            </p>
                          )}
                        </li>
                      )
                    })}
                  </ol>
                ) : (
                  <p className="py-6 text-center text-sm text-muted-foreground">لا توجد سجلات تدقيق</p>
                )}
              </div>
            </details>
          </section>
        </main>
      </div>

      <AlertDialog
        open={confirmWorkflowAction !== null}
        onOpenChange={(open) => {
          if (!open) closeWorkflowConfirmation()
        }}
      >
        <AlertDialogContent className="max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmIsReject ? (
                <>
                  سيتم رفض الطلب{' '}
                  <span dir="ltr" className="font-semibold text-foreground">{detail.identifier}</span>{' '}
                  وإلغاؤه. لا يمكن التراجع عن هذا الإجراء.
                </>
              ) : (
                <>
                  سيتم إلغاء الطلب{' '}
                  <span dir="ltr" className="font-semibold text-foreground">{detail.identifier}</span>.
                  لا يمكن التراجع عن هذا الإجراء.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {confirmError && (
            <p role="alert" className="mx-6 mb-4 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {confirmError}
            </p>
          )}
          <AlertDialogFooter>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void handleConfirmWorkflowAction()}
              loading={confirmWorkflowAction ? busyAction === `confirm-${confirmWorkflowAction}` : false}
              disabled={busy}
            >
              {confirmLabel}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={closeWorkflowConfirmation}
              disabled={busy}
            >
              تراجع
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmDelete} onOpenChange={(open) => !open && setConfirmDelete(false)}>
        <AlertDialogContent className="max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle>تأكيد حذف الطلب</AlertDialogTitle>
            <AlertDialogDescription>
              هل أنت متأكد من حذف الطلب{' '}
              <span dir="ltr" className="font-semibold text-foreground">{detail.identifier}</span>؟ سيتم حذف جميع
              سجلاته نهائياً.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError && (
            <p role="alert" className="mx-6 mb-4 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {deleteError}
            </p>
          )}
          <AlertDialogFooter>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void handleDelete()}
              loading={deleting}
              disabled={deleting}
            >
              حذف
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmDelete(false)}
              disabled={deleting}
            >
              تراجع
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={confirmAttachmentDelete !== null}
        onOpenChange={(open) => !open && setConfirmAttachmentDelete(null)}
      >
        <AlertDialogContent className="max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle>تأكيد حذف المرفق</AlertDialogTitle>
            <AlertDialogDescription>
              هل أنت متأكد من حذف المرفق{' '}
              <span dir="ltr" className="font-semibold text-foreground">
                {confirmAttachmentDelete?.fileName}
              </span>
              ؟ لا يمكن التراجع عن هذا الإجراء.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {attachmentDeleteError && (
            <p role="alert" className="mx-6 mb-4 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {attachmentDeleteError}
            </p>
          )}
          <AlertDialogFooter>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void handleAttachmentDelete()}
              loading={attachmentDeleting}
              disabled={attachmentDeleting}
            >
              حذف
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmAttachmentDelete(null)}
              disabled={attachmentDeleting}
            >
              تراجع
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function PageBreadcrumb() {
  return (
    <nav aria-label="مسار التنقل" className="flex min-w-0 flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
      <Link
        to="/requisitions"
        className="inline-flex items-center gap-1 rounded-sm transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
      >
        <ArrowRightIcon aria-hidden="true" className="size-4" />
        الطلبات
      </Link>
      <span aria-hidden="true" className="text-muted-foreground/60">/</span>
      <span aria-current="page" className="text-foreground">تفاصيل الطلب</span>
    </nav>
  )
}

function StageRail({ status }: { status: WorkflowStatus }) {
  const currentIndex = WORKFLOW_STAGES.indexOf(status)
  return (
    <ol className="flex items-center gap-1.5" aria-label="مراحل سير العمل">
      {WORKFLOW_STAGES.map((stage, index) => {
        const isComplete = index < currentIndex
        const isCurrent = index === currentIndex
        return (
          <li key={stage} aria-current={isCurrent ? 'step' : undefined} className="min-w-0 flex-1">
            <span
              aria-hidden="true"
              className={`block h-1.5 rounded-full ${
                isCurrent ? 'bg-primary' : isComplete ? 'bg-primary/40' : 'bg-muted'
              }`}
            />
            <span className="sr-only">{WORKFLOW_STATUS_META[stage].label}</span>
          </li>
        )
      })}
    </ol>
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
    <div className="grid min-w-0 grid-cols-[7rem_minmax(0,1fr)] items-baseline gap-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className={`min-w-0 break-words text-sm font-medium text-foreground ${numeric ? 'tabular-nums' : ''}`}>
        {ltr || numeric ? <bdi dir="ltr">{value}</bdi> : value}
      </dd>
    </div>
  )
}
