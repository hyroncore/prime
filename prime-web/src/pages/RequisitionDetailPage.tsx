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
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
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
import { useAttachmentPreview, isPreviewableAttachment } from '@/hooks/useAttachmentPreview'
import { useFileDropzone } from '@/hooks/useFileDropzone'
import { api } from '@/lib/api'
import {
  AUDIT_ACTION_META,
  CLIENT_RESPONSE_STATUS_META,
  formatBytes,
  formatDate,
  formatDateTime,
  formatOfferReference,
  getWorkflowStatusLabel,
  OFFER_PART_META,
  OFFER_TYPE_META,
  validateAttachment,
  WORKFLOW_STATUS_META,
} from '@/lib/format'
import type {
  AttachmentDto,
  ClientPartResponseDto,
  ClientResponseDecision,
  ClientResponseRoundDto,
  OfferPartType,
  OfferType,
  OfferWorkspaceDto,
  RequisitionDto,
  SubmitToClientRequest,
  WorkflowStatus,
} from '@/lib/types'
import { useAppStore } from '@/store'

const WORKFLOW_STAGES: WorkflowStatus[] = [
  'Draft',
  'InReview',
  'InProgress',
  'SentToClient',
  'ApprovedByClient',
  'UnderSupply',
  'Supplied',
]
const REVIEW_TYPE_LABELS = {
  InitialReview: 'المراجعة الأولية',
  ClientChangesReview: 'مراجعة تغييرات العميل',
  RevisedWorkReview: 'مراجعة العمل المعدل',
} as const

type OfferTypeChoice = 'Technical' | 'Financial' | 'Combined'
const OFFER_TYPE_CHOICES: {
  key: OfferTypeChoice
  value: OfferType
  label: string
  description: string
}[] = [
  {
    key: 'Technical',
    value: 'Separate',
    label: 'الفني',
    description: 'يُجهّز العرض الفني أولاً، ثم يتاح المالي بعد اعتماد العميل.',
  },
  {
    key: 'Financial',
    value: 'Separate',
    label: 'المالي',
    description: 'يُجهّز العرض المالي بعد اعتماد العرض الفني.',
  },
  {
    key: 'Combined',
    value: 'Combined',
    label: 'المدمج',
    description: 'يُجهّزان معاً: العرض الفني والعرض المالي.',
  },
]

type ConfirmationAction = 'reject' | 'cancel'
type DetailTab = 'request' | 'offers'
interface FailedAttachment {
  file: File
  error: string
}

interface PartSendEntry {
  round: ClientResponseRoundDto
  response: ClientPartResponseDto
}

function sortRoundsNewestFirst(rounds: ClientResponseRoundDto[]): ClientResponseRoundDto[] {
  return [...rounds].sort(
    (first, second) =>
      Date.parse(second.submittedAt) - Date.parse(first.submittedAt) || second.id - first.id,
  )
}

function getLatestPartResponses(
  roundsNewestFirst: ClientResponseRoundDto[],
): Map<OfferPartType, ClientPartResponseDto> {
  const latest = new Map<OfferPartType, ClientPartResponseDto>()
  for (const round of roundsNewestFirst) {
    for (const response of round.responses ?? []) {
      if (!latest.has(response.partType)) latest.set(response.partType, response)
    }
  }
  return latest
}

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
  offerContext: {
    offerType: OfferType | null
    clientResponseCount: number
    canSendFinancialSeparately: boolean
    pendingParts: OfferPartType[]
    canComplete: boolean
    dueToRejection: boolean
    bothPartsApproved: boolean
  },
) {
  if (requisition.requestStatus === 'Archived') return 'اكتمل الطلب وتمت أرشفته.'
  if (requisition.requestStatus === 'Cancelled') return 'أُلغي الطلب ولا توجد إجراءات أخرى.'
  if (requisition.workflowStatus === 'Supplied') return 'بانتظار الأرشفة التلقائية'
  if (requisition.requestStatus === 'Completed') return 'اكتمل الطلب ولا توجد إجراءات أخرى.'

  switch (requisition.workflowStatus) {
    case 'Draft':
      return 'أكمل بيانات الطلب والمستندات، ثم أرسله إلى المدير للمراجعة الأولية.'
    case 'InReview':
      return requisition.reviewType
        ? `بانتظار قرار المدير — ${REVIEW_TYPE_LABELS[requisition.reviewType]}.`
        : 'بانتظار قرار المدير.'
    case 'InProgress':
      if (hasRequestedChanges) {
        return 'نفّذ التعديلات المطلوبة، ثم أرسل العمل المعدّل لمراجعة المدير.'
      }
      if (!offerContext.offerType) {
        return 'اختر نوع العرض (مدمج أو منفصل)، ثم سجّل الإرسال إلى العميل.'
      }
      if (offerContext.canSendFinancialSeparately) {
        return 'وافق العميل على العرض الفني. جهّز العرض المالي ثم سجّل إرساله إلى العميل.'
      }
      if (offerContext.clientResponseCount === 0) {
        return offerContext.offerType === 'Combined'
          ? 'جهّز العرضين الفني والمالي، ثم سجّل إرسالهما إلى العميل.'
          : 'جهّز العرض الفني، ثم سجّل إرساله إلى العميل.'
      }
      return 'استكمل تجهيز العرض ثم سجّل الإرسال إلى العميل.'
    case 'SentToClient':
      if (offerContext.pendingParts.length > 0) {
        const pendingLabels = offerContext.pendingParts
          .map((partType) => OFFER_PART_META[partType].label)
          .join(' و')
        return `بانتظار رد العميل على ${pendingLabels}؛ سجّل الرد يدوياً عند استلامه.`
      }
      if (offerContext.canComplete && offerContext.dueToRejection) {
        return 'رفض العميل جزءاً من العرض. يمكنك إكمال الطلب واستكمال إجراءات الإغلاق.'
      }
      if (offerContext.bothPartsApproved) {
        return 'اعتمد العميل العرضين؛ سيبدأ التوريد من مرحلة معتمد من العميل.'
      }
      if (latestResponse?.status === 'Approved') {
        return 'اعتمد العميل العرض؛ سيبدأ التوريد من مرحلة معتمد من العميل.'
      }
      if (latestResponse?.status === 'Rejected') {
        return 'استكمل إجراء الإغلاق بعد تسجيل رفض العميل.'
      }
      if (
        latestResponse?.status === 'ChangesRequested' ||
        latestResponse?.status === 'DiscountRequested'
      ) {
        return 'طلب العميل تعديلات؛ بانتظار مراجعة المدير.'
      }
      return 'الطلب بانتظار رد العميل؛ سجّل الرد يدوياً عند استلامه.'
    case 'ApprovedByClient':
      return 'بدء التوريد'
    case 'UnderSupply':
      return 'تأكيد التوريد'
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
  const [activeTab, setActiveTab] = useState<DetailTab>('request')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [refreshError, setRefreshError] = useState<string | null>(null)
  const [notes, setNotes] = useState('')
  const [technicalNotes, setTechnicalNotes] = useState('')
  const [financialNotes, setFinancialNotes] = useState('')
  const [offerWorkspace, setOfferWorkspace] = useState<OfferWorkspaceDto | null>(null)
  const [offerError, setOfferError] = useState<string | null>(null)
  const [offerTypeDialogOpen, setOfferTypeDialogOpen] = useState(false)
  const [offerTypeChoice, setOfferTypeChoice] = useState<OfferTypeChoice | null>(null)
  const [confirmDeleteDraft, setConfirmDeleteDraft] = useState<OfferPartType | null>(null)
  const [draftDeleteError, setDraftDeleteError] = useState<string | null>(null)
  const seededWorkspaceRequisitionId = useRef<number | null>(null)
  const [responseType, setResponseType] = useState<ClientResponseDecision>('Approved')
  const [responsePartType, setResponsePartType] = useState<OfferPartType | null>(null)
  const [responseDate, setResponseDate] = useState<ResponseDateTimeParts>(() => getDefaultResponseDateTime())
  const [responseComments, setResponseComments] = useState('')
  const [responseFiles, setResponseFiles] = useState<File[]>([])
  const [responseAttachmentRoundId, setResponseAttachmentRoundId] = useState<number | null>(null)
  const [responseAttachmentPartType, setResponseAttachmentPartType] = useState<OfferPartType | null>(null)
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
  const [attachmentFailures, setAttachmentFailures] = useState<FailedAttachment[]>([])
  const [downloadingAttachmentId, setDownloadingAttachmentId] = useState<number | null>(null)
  const { isOpening: previewOpening, error: previewError, openPreview } = useAttachmentPreview()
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
      const canLoadOfferWorkspace =
        data.requestStatus === 'Active' &&
        data.createdById === currentUserId &&
        (role === 'User' || role === 'Manager')
      if (canLoadOfferWorkspace) {
        try {
          const workspace = await api.requisitions.offerWorkspace(requisitionId)
          setOfferWorkspace(workspace)
          if (seededWorkspaceRequisitionId.current !== requisitionId) {
            seededWorkspaceRequisitionId.current = requisitionId
            setTechnicalNotes(
              workspace.drafts.find((draft) => draft.partType === 'Technical')?.notes ?? '',
            )
            setFinancialNotes(
              workspace.drafts.find((draft) => draft.partType === 'Financial')?.notes ?? '',
            )
          }
        } catch {
          setOfferWorkspace(null)
        }
      } else {
        setOfferWorkspace(null)
      }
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
  }, [requisitionId, role, currentUserId])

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

  const uploadFiles = async (files: File[], replaceFailures = false) => {
    if (files.length === 0 || attachmentsBusy) return

    const failures: FailedAttachment[] = []
    const accepted: File[] = []
    for (const file of files) {
      const error = validateAttachment(file)
      if (error) failures.push({ file, error })
      else accepted.push(file)
    }

    if (accepted.length > 0) {
      setAttachmentsBusy(true)
      for (const file of accepted) {
        try {
          await api.requisitions.attachments.upload(requisitionId, file)
        } catch (error) {
          failures.push({
            file,
            error: error instanceof Error ? error.message : 'تعذر رفع أحد المرفقات',
          })
        }
      }
      setAttachmentsBusy(false)
    }

    setAttachmentFailures((current) =>
      replaceFailures ? failures : [...current, ...failures],
    )

    if (failures.length > 0) {
      toast({
        title: `تعذر رفع ${failures.length} من المرفقات (${files.length})`,
        description: failures[0].error,
        variant: 'destructive',
      })
    } else {
      successToast('تم رفع المرفقات بنجاح')
    }

    if (accepted.length > 0) {
      await load({ silent: true })
    }
  }

  const retryFailedAttachments = () => {
    if (attachmentsBusy || attachmentFailures.length === 0) return
    void uploadFiles(
      attachmentFailures.map((failure) => failure.file),
      true,
    )
  }

  const handleAttachmentFiles = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    void uploadFiles(files)
  }

  const dropzone = useFileDropzone(
    (files) => void uploadFiles(files),
    attachmentsBusy,
  )

  const handleAttachmentDownload = async (attachment: AttachmentDto) => {
    if (downloadingAttachmentId !== null) return
    setDownloadingAttachmentId(attachment.id)
    try {
      await api.attachments.download(attachment.id, attachment.fileName)
    } catch (error) {
      toast({
        title: 'تعذر تحميل المرفق',
        description:
          error instanceof Error ? error.message : 'حدث خطأ أثناء تحميل المرفق',
        variant: 'destructive',
      })
    } finally {
      setDownloadingAttachmentId(null)
    }
  }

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
    options?: { notesRequired?: boolean },
  ) => {
    const notesRequired = options?.notesRequired !== false
    const trimmedNotes = notes.trim()
    if (notesRequired && !trimmedNotes) {
      setStatusError('يرجى كتابة ملاحظات قبل تنفيذ الإجراء')
      return
    }
    setBusyAction(actionKey)
    setStatusError(null)
    try {
      await action(trimmedNotes)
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

  const uploadResponseAttachments = async (
    roundId: number,
    files: File[],
    partType: OfferPartType | null,
  ) => {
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
        await api.requisitions.attachments.upload(
          requisitionId,
          file,
          roundId,
          partType ?? undefined,
        )
      } catch (error) {
        failedFiles.push(file)
        errors.push(`${file.name}: ${error instanceof Error ? error.message : 'تعذر رفع الملف'}`)
      }
    }
    setResponseFiles(failedFiles)
    setResponseAttachmentRoundId(failedFiles.length > 0 ? roundId : null)
    setResponseAttachmentPartType(failedFiles.length > 0 ? partType : null)
    setResponseAttachmentError(errors.length > 0 ? errors.join('، ') : null)
    return failedFiles.length === 0
  }

  const retryResponseAttachments = async (roundId: number) => {
    setBusyAction('retry-response-attachments')
    try {
      const succeeded = await uploadResponseAttachments(
        roundId,
        responseFiles,
        responseAttachmentPartType,
      )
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
  const sortedResponseRounds = sortRoundsNewestFirst(clientResponseRounds)
  const partSends: Record<OfferPartType, PartSendEntry[]> = {
    Technical: [],
    Financial: [],
  }
  for (const round of sortedResponseRounds) {
    for (const partResponse of round.responses ?? []) {
      if (partResponse.partType === 'Technical' || partResponse.partType === 'Financial') {
        partSends[partResponse.partType].push({ round, response: partResponse })
      }
    }
  }
  const legacyResponseRounds = sortedResponseRounds.filter(
    (round) => (round.responses ?? []).length === 0,
  )
  const roundLevelAttachmentRounds = sortedResponseRounds
    .map((round) => ({
      round,
      attachments: round.attachments.filter((attachment) => !attachment.partType),
    }))
    .filter((item) => item.attachments.length > 0)
  const auditLogs = detail.auditLogs ?? []
  const requisitionAttachments = (detail.attachments ?? []).filter(
    (attachment) => attachment.clientResponseRoundId == null,
  )
  const latestResponse = sortedResponseRounds[0]
  const latestPartByType = getLatestPartResponses(sortedResponseRounds)
  const latestTechnical = latestPartByType.get('Technical')
  const latestFinancial = latestPartByType.get('Financial')
  const latestPartResponses = Array.from(latestPartByType.values())
  const latestResponseParts = latestResponse?.responses ?? []
  const hasOutstandingRevision =
    latestResponseParts.length > 0
      ? latestResponseParts.some(
          (partResponse) =>
            partResponse.status === 'ChangesRequested' ||
            partResponse.status === 'DiscountRequested',
        )
      : latestResponse?.status === 'ChangesRequested' ||
        latestResponse?.status === 'DiscountRequested'
  const hasRequestedChanges =
    hasOutstandingRevision ||
    (clientResponseRounds.length === 0 &&
      auditLogs.some((log) => log.action === 'ReviewChangesRequired'))
  const offerType = detail.offerType ?? null
  const hasSentFinancial = clientResponseRounds.some((round) =>
    (round.responses ?? []).some((response) => response.partType === 'Financial'),
  )
  const canSubmitAsOwner = (role === 'User' || role === 'Manager') && isOwner
  const canSubmitInitialReview = canSubmitAsOwner && isActive && detail.workflowStatus === 'Draft'
  const canReview = isManagerReviewer && isActive && detail.workflowStatus === 'InReview'
  const canSelectOfferType =
    canSubmitAsOwner &&
    isActive &&
    detail.workflowStatus === 'InProgress' &&
    clientResponseRounds.length === 0
  const canSendInitialOffer =
    canSubmitAsOwner &&
    isActive &&
    detail.workflowStatus === 'InProgress' &&
    !hasRequestedChanges &&
    offerType != null &&
    clientResponseRounds.length === 0
  const canSendFinancialSeparately =
    canSubmitAsOwner &&
    isActive &&
    detail.workflowStatus === 'InProgress' &&
    !hasRequestedChanges &&
    offerType === 'Separate' &&
    latestTechnical?.status === 'Approved' &&
    !hasSentFinancial
  const canSubmitToClient = canSendInitialOffer || canSendFinancialSeparately
  const partsToSend: OfferPartType[] = canSendFinancialSeparately
    ? ['Financial']
    : canSendInitialOffer
      ? offerType === 'Combined'
        ? ['Technical', 'Financial']
        : ['Technical']
      : []
  const canEditOfferDraft = (partType: OfferPartType) => {
    if (
      !canSubmitAsOwner ||
      !isActive ||
      detail.workflowStatus !== 'InProgress' ||
      hasOutstandingRevision
    ) {
      return false
    }
    if (clientResponseRounds.length === 0) return true
    return partType === 'Financial' && canSendFinancialSeparately
  }
  const offerDraftParts: OfferPartType[] =
    canEditOfferDraft('Technical') || canEditOfferDraft('Financial')
      ? clientResponseRounds.length === 0
        ? ['Technical', 'Financial']
        : ['Financial']
      : []
  const showOfferPreparation =
    isActive &&
    (canSelectOfferType || Boolean(offerType) || offerDraftParts.length > 0 || canSubmitToClient)
  const canSubmitRevisedWork =
    canSubmitAsOwner && isActive && detail.workflowStatus === 'InProgress' &&
    hasRequestedChanges
  const pendingRound = sortedResponseRounds.find(
    (round) =>
      round.status === 'Pending' ||
      (round.responses ?? []).some((response) => response.status === 'Pending'),
  )
  const pendingParts = (pendingRound?.responses ?? [])
    .filter((response) => response.status === 'Pending')
    .map((response) => response.partType)
  const hasLegacyPendingRound =
    pendingRound != null && (pendingRound.responses?.length ?? 0) === 0
  const canRecordResponse =
    canSubmitAsOwner &&
    isActive &&
    detail.workflowStatus === 'SentToClient' &&
    pendingRound != null &&
    (pendingParts.length > 0 || hasLegacyPendingRound)
  const effectiveResponsePartType: OfferPartType | null =
    pendingParts.length > 0
      ? responsePartType && pendingParts.includes(responsePartType)
        ? responsePartType
        : pendingParts[0]
      : null
  const effectiveResponseType: ClientResponseDecision =
    effectiveResponsePartType !== 'Financial' && responseType === 'DiscountRequested'
      ? 'Approved'
      : responseType
  const hasRejectedPart = latestPartResponses.some((partResponse) => partResponse.status === 'Rejected')
  const bothPartsApproved =
    latestTechnical?.status === 'Approved' && latestFinancial?.status === 'Approved'
  const dueToRejection =
    hasRejectedPart ||
    (latestPartResponses.length === 0 && latestResponse?.status === 'Rejected')
  const canComplete =
    canSubmitAsOwner &&
    isActive &&
    detail.workflowStatus === 'SentToClient' &&
    dueToRejection
  const canStartSupply =
    canSubmitAsOwner &&
    isActive &&
    detail.workflowStatus === 'ApprovedByClient'
  const canConfirmSupply =
    canSubmitAsOwner &&
    isActive &&
    detail.workflowStatus === 'UnderSupply'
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
    canSubmitInitialReview || canReview || canSubmitRevisedWork ||
    canRecordResponse || canComplete || canStartSupply || canConfirmSupply || canCancel
  const hasActionAboveCancel =
    canSubmitInitialReview || canReview || canSubmitRevisedWork ||
    canRecordResponse || canComplete || canStartSupply || canConfirmSupply
  const hasNotesAction =
    canSubmitInitialReview || canReview || canSubmitRevisedWork ||
    canComplete || canStartSupply || canConfirmSupply || canCancel
  const notesRequired = canSubmitInitialReview || canReview || canCancel
  const nextAction = getNextRequiredAction(detail, latestResponse, hasRequestedChanges, {
    offerType,
    clientResponseCount: clientResponseRounds.length,
    canSendFinancialSeparately,
    pendingParts,
    canComplete,
    dueToRejection,
    bothPartsApproved,
  })
  const isTerminalRequest = !isActive
  const confirmIsReject = confirmWorkflowAction === 'reject'
  const confirmLabel = confirmIsReject ? 'رفض الطلب' : 'إلغاء الطلب'
  const confirmTitle = confirmIsReject ? 'تأكيد رفض الطلب' : 'تأكيد إلغاء الطلب'

  const openOfferTypeDialog = () => {
    if (!canSelectOfferType || busy) return
    setOfferError(null)
    setOfferTypeChoice(null)
    setOfferTypeDialogOpen(true)
  }

  const closeOfferTypeDialog = () => {
    if (busyAction === 'offer-type') return
    setOfferTypeDialogOpen(false)
    setOfferTypeChoice(null)
    setOfferError(null)
  }

  const handleOfferTypeChange = async (value: OfferType): Promise<boolean> => {
    if (busy) return false
    setBusyAction('offer-type')
    setOfferError(null)
    try {
      await api.requisitions.setOfferType(requisitionId, value)
      await load({ silent: true })
      successToast('تم حفظ نوع العرض')
      return true
    } catch (e) {
      setOfferError(e instanceof Error ? e.message : 'تعذر حفظ نوع العرض')
      return false
    } finally {
      setBusyAction(null)
    }
  }

  const handleConfirmOfferType = async () => {
    if (!offerTypeChoice || !canSelectOfferType) return
    if (offerTypeChoice === 'Financial' && !canSendFinancialSeparately) return
    const choice = OFFER_TYPE_CHOICES.find((option) => option.key === offerTypeChoice)
    if (!choice) return
    const saved = await handleOfferTypeChange(choice.value)
    if (saved) {
      setOfferTypeDialogOpen(false)
      setOfferTypeChoice(null)
    }
  }

  const handleSaveOfferDraft = async (partType: OfferPartType) => {
    const notes = (partType === 'Technical' ? technicalNotes : financialNotes).trim()
    setBusyAction(`save-draft-${partType}`)
    setOfferError(null)
    try {
      const workspace = await api.requisitions.saveOfferDraft(
        requisitionId,
        partType,
        notes || null,
      )
      setOfferWorkspace(workspace)
      successToast(
        partType === 'Technical'
          ? 'تم حفظ مسودة العرض الفني'
          : 'تم حفظ مسودة العرض المالي',
      )
    } catch (e) {
      setOfferError(e instanceof Error ? e.message : 'تعذر حفظ مسودة العرض')
    } finally {
      setBusyAction(null)
    }
  }

  const requestDeleteOfferDraft = (partType: OfferPartType) => {
    setDraftDeleteError(null)
    setConfirmDeleteDraft(partType)
  }

  const handleDeleteOfferDraft = async () => {
    if (!confirmDeleteDraft) return
    const partType = confirmDeleteDraft
    setBusyAction(`delete-draft-${partType}`)
    setDraftDeleteError(null)
    try {
      await api.requisitions.deleteOfferDraft(requisitionId, partType)
      setOfferWorkspace((current) =>
        current
          ? {
              ...current,
              drafts: current.drafts.filter((draft) => draft.partType !== partType),
            }
          : current,
      )
      if (partType === 'Technical') setTechnicalNotes('')
      else setFinancialNotes('')
      setConfirmDeleteDraft(null)
      successToast(
        partType === 'Technical'
          ? 'تم حذف مسودة العرض الفني'
          : 'تم حذف مسودة العرض المالي',
      )
    } catch (e) {
      setDraftDeleteError(e instanceof Error ? e.message : 'تعذر حذف مسودة العرض')
    } finally {
      setBusyAction(null)
    }
  }

  const handleSubmitToClient = async () => {
    if (partsToSend.length === 0) return
    const payload: SubmitToClientRequest = {}
    if (partsToSend.includes('Technical')) {
      payload.technicalNotes = technicalNotes.trim() || null
    }
    if (partsToSend.includes('Financial')) {
      payload.financialNotes = financialNotes.trim() || null
    }
    setBusyAction('submit-client')
    setOfferError(null)
    try {
      await api.requisitions.submitToClient(requisitionId, payload)
      if (partsToSend.includes('Technical')) setTechnicalNotes('')
      if (partsToSend.includes('Financial')) setFinancialNotes('')
      setOfferWorkspace((current) =>
        current
          ? {
              ...current,
              drafts: current.drafts.filter((draft) => !partsToSend.includes(draft.partType)),
            }
          : current,
      )
      await load({ silent: true })
      successToast(
        canSendFinancialSeparately
          ? 'تم تسجيل إرسال العرض المالي إلى العميل'
          : offerType === 'Combined'
            ? 'تم تسجيل إرسال العرضين إلى العميل'
            : 'تم تسجيل إرسال العرض الفني إلى العميل',
      )
    } catch (e) {
      setOfferError(e instanceof Error ? e.message : 'تعذر إرسال الطلب إلى العميل')
    } finally {
      setBusyAction(null)
    }
  }

  const handleRecordClientResponse = async () => {
    if (!pendingRound) {
      setStatusError('لا يوجد إرسال معلق بانتظار رد العميل.')
      return
    }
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
      const partType = effectiveResponsePartType
      await api.requisitions.recordClientResponse(requisitionId, {
        responseType: effectiveResponseType,
        responseDate: responseDateIso,
        comments: responseComments.trim() || null,
        partType,
      })
      if (responseFiles.length > 0) {
        await uploadResponseAttachments(pendingRound.id, responseFiles, partType)
      } else {
        setResponseFiles([])
        setResponseAttachmentRoundId(null)
        setResponseAttachmentPartType(null)
      }
      setResponseComments('')
      setResponseType('Approved')
      setResponsePartType(null)
      await load({ silent: true })
      successToast('تم تسجيل رد العميل')
    } catch (e) {
      setStatusError(e instanceof Error ? e.message : 'تعذر تسجيل رد العميل')
      await load({ silent: true })
    } finally {
      setBusyAction(null)
    }
  }

  const renderPartSend = (entry: PartSendEntry, isEarlier = false) => {
    const { round, response } = entry
    const partAttachments = round.attachments.filter(
      (attachment) => attachment.partType === response.partType,
    )
    const offerReference = formatOfferReference(response.offerNumber, response.offerRevision)
    return (
      <article
        key={`${round.id}-${response.partType}`}
        className="min-w-0 space-y-2 rounded-xl border border-border p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {offerReference && (
              <span
                dir="ltr"
                className="rounded-md bg-muted px-2 py-0.5 text-xs font-medium tabular-nums text-foreground"
              >
                {offerReference}
              </span>
            )}
            {isEarlier && (
              <span className="text-xs text-muted-foreground">إرسال سابق</span>
            )}
          </div>
          <StatusBadge status={response.status} />
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <time className="tabular-nums" dateTime={round.submittedAt}>
            أُرسل {formatDateTime(round.submittedAt)}
          </time>
          {round.submittedByName && (
            <span>سُجّل الإرسال بواسطة {round.submittedByName}</span>
          )}
        </div>
        {response.submissionNotes && (
          <div className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">ملاحظات الإرسال</p>
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">
              {response.submissionNotes}
            </p>
          </div>
        )}
        {response.responseDate && (
          <p className="text-xs text-muted-foreground tabular-nums">
            تاريخ الرد: {formatDateTime(response.responseDate)}
          </p>
        )}
        {response.comments && (
          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">
            {response.comments}
          </p>
        )}
        {response.recordedByName && (
          <p className="text-xs text-muted-foreground">
            سُجل يدوياً بواسطة {response.recordedByName}
          </p>
        )}
        {partAttachments.length > 0 && (
          <ul className="min-w-0 space-y-2 border-t pt-2">
            {partAttachments.map((attachment) => (
              <li
                key={attachment.id}
                className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1"
              >
                <button
                  type="button"
                  dir="ltr"
                  onClick={() => void handleAttachmentDownload(attachment)}
                  disabled={downloadingAttachmentId !== null}
                  className="min-w-0 break-all rounded-sm text-start text-sm text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:cursor-wait disabled:opacity-64"
                >
                  {attachment.fileName}
                </button>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {formatBytes(attachment.sizeBytes)}
                </span>
                {isPreviewableAttachment(attachment) && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`معاينة ${attachment.fileName}`}
                    onClick={() => void openPreview(attachment)}
                    disabled={previewOpening}
                    className="shrink-0 text-primary"
                  >
                    معاينة
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </article>
    )
  }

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
              disabled={busy}
              onClick={() => navigate(`/requisitions/${detail.id}/print`)}
            >
              <PrinterIcon aria-hidden="true" />
              طباعة
            </Button>
            {canEdit && (
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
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
                disabled={busy}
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

              {statusError && (
                <p
                  id="status-change-error"
                  role="alert"
                  className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
                >
                  {statusError}
                </p>
              )}

              {hasWorkflowAction && (
                <div className="min-w-0 space-y-4 border-t pt-4">
                  {hasNotesAction && (
                    <div className="min-w-0 space-y-1.5">
                      <Label htmlFor="status-change-notes">
                        ملاحظات الإجراء
                        {!notesRequired && (
                          <span className="text-xs font-normal text-muted-foreground">(اختياري)</span>
                        )}
                      </Label>
                      <Textarea
                        id="status-change-notes"
                        value={notes}
                        onChange={(event) => setNotes(event.target.value)}
                        placeholder="أضف ملاحظات موجزة للإجراء"
                        disabled={busy}
                        aria-required={notesRequired || undefined}
                        aria-invalid={Boolean(statusError)}
                        aria-describedby={statusError ? 'status-change-error' : undefined}
                        rows={4}
                      />
                    </div>
                  )}

                  {canRecordResponse && (
                    <div className="min-w-0 space-y-3">
                      {effectiveResponsePartType && (
                        <div className="min-w-0 space-y-1.5">
                          <Label htmlFor="client-response-part">الجزء</Label>
                          <Select
                            value={effectiveResponsePartType}
                            onValueChange={(value) => {
                              if (value !== 'Technical' && value !== 'Financial') return
                              setResponsePartType(value)
                              if (value !== 'Financial' && responseType === 'DiscountRequested') {
                                setResponseType('Approved')
                              }
                            }}
                            disabled={busy || pendingParts.length <= 1}
                            itemToStringLabel={(value) =>
                              value === 'Technical' || value === 'Financial'
                                ? OFFER_PART_META[value].label
                                : String(value ?? '')
                            }
                          >
                            <SelectTrigger id="client-response-part" className="w-full min-w-0">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectPopup>
                              {pendingParts.map((partType) => (
                                <SelectItem key={partType} value={partType}>
                                  {OFFER_PART_META[partType].label}
                                </SelectItem>
                              ))}
                            </SelectPopup>
                          </Select>
                        </div>
                      )}

                      <div className="min-w-0 space-y-1.5">
                        <Label htmlFor="client-response-type">رد العميل</Label>
                        <Select
                          value={effectiveResponseType}
                          onValueChange={(value) => setResponseType(value as ClientResponseDecision)}
                          disabled={busy}
                          itemToStringLabel={(value) =>
                            typeof value === 'string' && value in CLIENT_RESPONSE_STATUS_META
                              ? CLIENT_RESPONSE_STATUS_META[value as ClientResponseDecision].label
                              : String(value ?? '')
                          }
                        >
                          <SelectTrigger id="client-response-type" className="w-full min-w-0">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectPopup>
                            <SelectItem value="Approved">موافقة</SelectItem>
                            <SelectItem value="Rejected">رفض</SelectItem>
                            <SelectItem value="ChangesRequested">طلب تغييرات</SelectItem>
                            {effectiveResponsePartType === 'Financial' && (
                              <SelectItem value="DiscountRequested">طلب خصم</SelectItem>
                            )}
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
                        <Label htmlFor="client-response-comments">تعليقات العميل (اختياري)</Label>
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

                    {canSubmitRevisedWork && (
                      <Button
                        type="button"
                        className="w-full"
                        onClick={() => void handleWorkflowRequest(
                          (message) => api.requisitions.submitRevisedWork(requisitionId, message || undefined),
                          'تم إرسال العمل المعدل للمراجعة',
                          'تعذر إرسال العمل للمراجعة',
                          'submit-revised',
                          { notesRequired: false },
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
                          (message) => api.requisitions.complete(requisitionId, message || undefined),
                          'تم إكمال الطلب',
                          'تعذر إكمال الطلب',
                          'complete',
                          { notesRequired: false },
                        )}
                        disabled={busy}
                        loading={busyAction === 'complete'}
                      >
                        إكمال الطلب
                      </Button>
                    )}

                    {canStartSupply && (
                      <Button
                        type="button"
                        className="w-full"
                        onClick={() => void handleWorkflowRequest(
                          (message) => api.requisitions.startSupply(requisitionId, message || undefined),
                          'تم بدء التوريد',
                          'تعذر بدء التوريد',
                          'start-supply',
                          { notesRequired: false },
                        )}
                        disabled={busy}
                        loading={busyAction === 'start-supply'}
                      >
                        بدء التوريد
                      </Button>
                    )}

                    {canConfirmSupply && (
                      <Button
                        type="button"
                        className="w-full"
                        onClick={() => void handleWorkflowRequest(
                          (message) => api.requisitions.confirmSupply(requisitionId, message || undefined),
                          'تم تأكيد التوريد',
                          'تعذر تأكيد التوريد',
                          'confirm-supply',
                          { notesRequired: false },
                        )}
                        disabled={busy}
                        loading={busyAction === 'confirm-supply'}
                      >
                        تأكيد التوريد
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

        <main className="min-w-0 lg:col-start-1 lg:row-start-1">
          <Tabs
            value={activeTab}
            onValueChange={(value) => setActiveTab(value as DetailTab)}
            dir="rtl"
            className="min-w-0 gap-6"
          >
            <TabsList
              variant="underline"
              className="w-full justify-stretch border-b border-border"
              aria-label="أقسام الطلب"
            >
              <TabsTrigger type="button" value="request" className="min-w-0 flex-1 px-2">
                الطلب
              </TabsTrigger>
              <TabsTrigger type="button" value="offers" className="min-w-0 flex-1 px-2">
                العروض
              </TabsTrigger>
            </TabsList>

            {previewError && (
              <p role="alert" className="text-xs text-muted-foreground">
                {previewError}
              </p>
            )}

            <TabsContent value="request" className="min-w-0 space-y-8">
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
                disabled={attachmentsBusy}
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

              {attachmentFailures.length > 0 && (
                <div
                  role="alert"
                  className="mb-4 space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3"
                >
                  <ul className="space-y-1 text-sm text-destructive">
                    {attachmentFailures.map((failure, index) => (
                      <li
                        key={`${failure.file.name}-${failure.file.size}-${index}`}
                        className="break-words"
                      >
                        {failure.file.name}: {failure.error}
                      </li>
                    ))}
                  </ul>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={retryFailedAttachments}
                    disabled={attachmentsBusy}
                    loading={attachmentsBusy}
                  >
                    إعادة رفع المرفقات ({attachmentFailures.length})
                  </Button>
                </div>
              )}

              {requisitionAttachments.length > 0 ? (
                <>
                  <ul className="divide-y divide-border">
                    {requisitionAttachments.map((attachment) => (
                      <li key={attachment.id} className="flex min-w-0 flex-wrap items-center gap-2 py-3">
                        <button
                          type="button"
                          dir="ltr"
                          onClick={() => void handleAttachmentDownload(attachment)}
                          disabled={downloadingAttachmentId !== null}
                          className="min-w-0 flex-1 rounded-sm text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:cursor-wait disabled:opacity-64"
                        >
                          <span className="block truncate text-sm font-medium text-foreground hover:text-primary">
                            {attachment.fileName}
                          </span>
                          <span className="mt-0.5 block text-xs text-muted-foreground tabular-nums">
                            {formatBytes(attachment.sizeBytes)}، {formatDate(attachment.uploadedAt)}
                          </span>
                        </button>
                        {isPreviewableAttachment(attachment) && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={`معاينة ${attachment.fileName}`}
                            onClick={() => void openPreview(attachment)}
                            disabled={previewOpening}
                            className="shrink-0 text-primary"
                          >
                            معاينة
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={`تحميل ${attachment.fileName}`}
                          onClick={() => void handleAttachmentDownload(attachment)}
                          disabled={downloadingAttachmentId !== null}
                          loading={downloadingAttachmentId === attachment.id}
                          className="shrink-0 text-primary"
                        >
                          <DownloadSimpleIcon aria-hidden="true" className="size-4" />
                          تحميل
                        </Button>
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
                          {log.offerReference && (
                            <p className="mt-1 text-xs text-muted-foreground">
                              رقم العرض:{' '}
                              <span dir="ltr" className="font-medium tabular-nums text-foreground">
                                {log.offerReference}
                              </span>
                            </p>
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

            </TabsContent>

            <TabsContent value="offers" className="min-w-0 space-y-6">
              <section aria-labelledby="offer-summary-heading" className="min-w-0 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 id="offer-summary-heading" className="text-base font-semibold text-foreground">
                    ملخص العرض
                  </h2>
                  {offerType && canSelectOfferType && !isTerminalRequest && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={openOfferTypeDialog}
                      disabled={busy}
                    >
                      تغيير النوع
                    </Button>
                  )}
                </div>

                {offerType ? (
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm text-muted-foreground">نوع العرض</span>
                      <span className="text-sm font-semibold text-foreground">
                        {OFFER_TYPE_META[offerType].label}
                      </span>
                    </div>
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      {OFFER_TYPE_META[offerType].description}
                    </p>
                  </div>
                ) : (
                  <div className="min-w-0 space-y-3">
                    <p className="text-sm text-muted-foreground">لا يوجد عرض بعد.</p>
                    {showOfferPreparation && canSelectOfferType && !isTerminalRequest && (
                      <Button type="button" onClick={openOfferTypeDialog} disabled={busy}>
                        <PlusIcon aria-hidden="true" />
                        إضافة عرض
                      </Button>
                    )}
                  </div>
                )}
              </section>

              {offerError && !offerTypeDialogOpen && (
                <p
                  role="alert"
                  className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
                >
                  {offerError}
                </p>
              )}

              {offerDraftParts.length > 0 && (
                <div className="min-w-0 space-y-5 border-t pt-5">
                  {offerDraftParts.map((partType, index) => {
                    const draft = offerWorkspace?.drafts.find(
                      (item) => item.partType === partType,
                    )
                    const notesValue =
                      partType === 'Technical' ? technicalNotes : financialNotes
                    const expectedNumber =
                      partType === 'Technical'
                        ? offerWorkspace?.expectedTechnicalNumber
                        : offerWorkspace?.expectedFinancialNumber
                    const inputId =
                      partType === 'Technical'
                        ? 'technical-offer-notes'
                        : 'financial-offer-notes'
                    return (
                      <section
                        key={partType}
                        aria-labelledby={`offer-draft-${partType}-heading`}
                        className={
                          index > 0
                            ? 'min-w-0 space-y-3 border-t pt-5'
                            : 'min-w-0 space-y-3'
                        }
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3
                            id={`offer-draft-${partType}-heading`}
                            className="text-sm font-semibold text-foreground"
                          >
                            {OFFER_PART_META[partType].label}
                          </h3>
                          <div className="flex flex-wrap items-center gap-2">
                            {draft && <Badge variant="secondary">مسودة محفوظة</Badge>}
                            {expectedNumber && (
                              <span className="text-xs text-muted-foreground">
                                الرقم المتوقع:{' '}
                                <span dir="ltr" className="font-medium tabular-nums text-foreground">
                                  {expectedNumber}
                                </span>
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="min-w-0 space-y-1.5">
                          <Label htmlFor={inputId}>
                            ملاحظات {OFFER_PART_META[partType].label} (اختياري)
                          </Label>
                          <Textarea
                            id={inputId}
                            value={notesValue}
                            onChange={(event) => {
                              if (partType === 'Technical') setTechnicalNotes(event.target.value)
                              else setFinancialNotes(event.target.value)
                            }}
                            placeholder={`أضف ملاحظات ${OFFER_PART_META[partType].label}`}
                            disabled={busy}
                            rows={3}
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => void handleSaveOfferDraft(partType)}
                            disabled={busy}
                            loading={busyAction === `save-draft-${partType}`}
                          >
                            حفظ المسودة
                          </Button>
                          {draft && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="text-destructive hover:bg-destructive/5"
                              aria-haspopup="dialog"
                              onClick={() => requestDeleteOfferDraft(partType)}
                              disabled={busy}
                            >
                              حذف المسودة
                            </Button>
                          )}
                        </div>
                      </section>
                    )
                  })}
                </div>
              )}

              {canSubmitToClient && (
                <div className="min-w-0 border-t pt-5">
                  <Button
                    type="button"
                    className="w-full"
                    onClick={() => void handleSubmitToClient()}
                    disabled={busy}
                    loading={busyAction === 'submit-client'}
                  >
                    {canSendFinancialSeparately
                      ? 'تسجيل إرسال العرض المالي'
                      : offerType === 'Combined'
                        ? 'تسجيل إرسال العرضين للعميل'
                        : 'تسجيل إرسال العرض الفني'}
                  </Button>
                </div>
              )}

              {clientResponseRounds.length === 0 && offerType && (
                <section className="min-w-0 border-t pt-5">
                  <p className="text-sm text-muted-foreground">لم يتم إرسال العرض بعد.</p>
                </section>
              )}

              {clientResponseRounds.length > 0 && (
                <section
                  id="client-response-history"
                  aria-labelledby="responses-heading"
                  className="min-w-0 space-y-4 border-t pt-6"
                >
                  <h2 id="responses-heading" className="text-base font-semibold text-foreground">
                    سجل العروض وردود العميل
                  </h2>

                  {canSubmitAsOwner && responseFiles.length > 0 && responseAttachmentError && (
                    <div role="alert" className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                      <p className="text-sm text-destructive">
                        تم تسجيل الرد، لكن تعذر رفع بعض المرفقات. يمكنك إعادة المحاولة دون تسجيل الرد مرة أخرى.
                      </p>
                      <p className="break-words text-xs text-muted-foreground">{responseAttachmentError}</p>
                      <ul className="space-y-0.5 text-xs text-destructive">
                        {responseFiles.map((file, index) => (
                          <li key={`${file.name}-${file.size}-${index}`} dir="ltr" className="truncate text-start">
                            {file.name}
                          </li>
                        ))}
                      </ul>
                      {responseAttachmentRoundId !== null && (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => void retryResponseAttachments(responseAttachmentRoundId)}
                          disabled={busy}
                          loading={busyAction === 'retry-response-attachments'}
                        >
                          إعادة رفع المرفقات ({responseFiles.length})
                        </Button>
                      )}
                    </div>
                  )}

                  <div className="min-w-0 space-y-6">
                    {(['Technical', 'Financial'] as OfferPartType[]).map((partType) => {
                      const sends = partSends[partType]
                      if (sends.length === 0) return null
                      const current = sends[0]
                      const earlier = sends.slice(1)
                      return (
                        <section
                          key={partType}
                          aria-labelledby={`${partType}-offers-heading`}
                          className="min-w-0 space-y-3"
                        >
                          <h3
                            id={`${partType}-offers-heading`}
                            className="text-sm font-semibold text-foreground"
                          >
                            {OFFER_PART_META[partType].label}
                          </h3>
                          {renderPartSend(current)}
                          {earlier.length > 0 && (
                            <details className="group rounded-xl border border-border bg-muted/10">
                              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm font-medium text-muted-foreground outline-none marker:hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background [&::-webkit-details-marker]:hidden">
                                <span>الإرسالات السابقة ({earlier.length})</span>
                                <CaretDownIcon
                                  aria-hidden="true"
                                  className="size-4 shrink-0 transition-transform group-open:rotate-180"
                                />
                              </summary>
                              <div className="min-w-0 space-y-3 border-t p-4">
                                {earlier.map((entry) => renderPartSend(entry, true))}
                              </div>
                            </details>
                          )}
                        </section>
                      )
                    })}

                    {legacyResponseRounds.length > 0 && (
                      <section aria-labelledby="legacy-responses-heading" className="min-w-0 space-y-3">
                        <h3 id="legacy-responses-heading" className="text-sm font-semibold text-foreground">
                          سجل الإرسال السابق
                        </h3>
                        <div className="min-w-0 space-y-3">
                          {legacyResponseRounds.map((response) => (
                            <article
                              key={response.id}
                              className="min-w-0 space-y-2 rounded-xl border border-border p-4"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <time
                                  className="text-xs text-muted-foreground tabular-nums"
                                  dateTime={response.submittedAt}
                                >
                                  أُرسل {formatDateTime(response.submittedAt)}
                                </time>
                                <StatusBadge status={response.status} />
                              </div>
                              {response.submittedByName && (
                                <p className="text-xs text-muted-foreground">
                                  سُجّل الإرسال بواسطة {response.submittedByName}
                                </p>
                              )}
                              {response.responseDate && (
                                <p className="text-xs text-muted-foreground tabular-nums">
                                  تاريخ الرد: {formatDateTime(response.responseDate)}
                                </p>
                              )}
                              {response.comments && (
                                <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">
                                  {response.comments}
                                </p>
                              )}
                              {response.recordedByName && response.responseDate && (
                                <p className="text-xs text-muted-foreground">
                                  سُجل يدوياً بواسطة {response.recordedByName}
                                </p>
                              )}
                            </article>
                          ))}
                        </div>
                      </section>
                    )}

                    {roundLevelAttachmentRounds.length > 0 && (
                      <section aria-labelledby="round-attachments-heading" className="min-w-0 space-y-3">
                        <h3 id="round-attachments-heading" className="text-sm font-semibold text-foreground">
                          مرفقات الإرسال
                        </h3>
                        <div className="min-w-0 space-y-3">
                          {roundLevelAttachmentRounds.map(({ round, attachments }) => (
                            <div key={round.id} className="min-w-0 space-y-2 rounded-xl border border-border p-4">
                              <p className="text-xs text-muted-foreground tabular-nums">
                                {formatDateTime(round.submittedAt)}
                              </p>
                              <ul className="min-w-0 space-y-2">
                                {attachments.map((attachment) => (
                                  <li
                                    key={attachment.id}
                                    className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1"
                                  >
                                    <button
                                      type="button"
                                      dir="ltr"
                                      onClick={() => void handleAttachmentDownload(attachment)}
                                      disabled={downloadingAttachmentId !== null}
                                      className="min-w-0 break-all rounded-sm text-start text-sm text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:cursor-wait disabled:opacity-64"
                                    >
                                      {attachment.fileName}
                                    </button>
                                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                                      {formatBytes(attachment.sizeBytes)}
                                    </span>
                                    {isPreviewableAttachment(attachment) && (
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        aria-label={`معاينة ${attachment.fileName}`}
                                        onClick={() => void openPreview(attachment)}
                                        disabled={previewOpening}
                                        className="shrink-0 text-primary"
                                      >
                                        معاينة
                                      </Button>
                                    )}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          ))}
                        </div>
                      </section>
                    )}
                  </div>
                </section>
              )}
            </TabsContent>
          </Tabs>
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

      <AlertDialog
        open={confirmDeleteDraft !== null}
        onOpenChange={(open) => {
          if (!open && busyAction === null) {
            setConfirmDeleteDraft(null)
            setDraftDeleteError(null)
          }
        }}
      >
        <AlertDialogContent className="max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle>تأكيد حذف المسودة</AlertDialogTitle>
            <AlertDialogDescription>
              هل أنت متأكد من حذف مسودة{' '}
              {confirmDeleteDraft ? OFFER_PART_META[confirmDeleteDraft].label : ''}؟ سيتم حذف
              المحتوى المحفوظ فقط دون تغيير أرقام العروض أو حالة الطلب.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {draftDeleteError && (
            <p role="alert" className="mx-6 mb-4 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {draftDeleteError}
            </p>
          )}
          <AlertDialogFooter>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void handleDeleteOfferDraft()}
              loading={
                confirmDeleteDraft !== null &&
                busyAction === `delete-draft-${confirmDeleteDraft}`
              }
              disabled={busy}
            >
              حذف
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setConfirmDeleteDraft(null)
                setDraftDeleteError(null)
              }}
              disabled={busy}
            >
              تراجع
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog
        open={offerTypeDialogOpen}
        onOpenChange={(open) => {
          if (!open) closeOfferTypeDialog()
        }}
      >
        <DialogContent dir="rtl" className="max-w-lg">
          <DialogHeader className="pb-4">
            <DialogTitle className="text-base font-bold">اختيار نوع العرض</DialogTitle>
            <DialogDescription className="text-xs">
              اختر ما سيتم تجهيزه للعميل.
            </DialogDescription>
          </DialogHeader>
          <div className="min-w-0 space-y-3 px-6 pb-6">
            {offerType && (
              <p className="text-xs text-muted-foreground">
                النوع الحالي:{' '}
                <span className="font-medium text-foreground">
                  {OFFER_TYPE_META[offerType].label}
                </span>
              </p>
            )}
            <div role="radiogroup" aria-label="نوع العرض" className="space-y-2">
              {OFFER_TYPE_CHOICES.map((option) => {
                const disabled =
                  busy || (option.key === 'Financial' && !canSendFinancialSeparately)
                const selected = offerTypeChoice === option.key
                return (
                  <label
                    key={option.key}
                    className={`flex items-start gap-3 rounded-lg border px-4 py-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ${
                      disabled
                        ? 'cursor-not-allowed opacity-60'
                        : selected
                          ? 'cursor-pointer border-primary bg-muted/30'
                          : 'cursor-pointer border-border hover:bg-muted/20'
                    }`}
                  >
                    <input
                      type="radio"
                      name="offer-type-choice"
                      value={option.key}
                      checked={selected}
                      onChange={() => setOfferTypeChoice(option.key)}
                      disabled={disabled}
                      className="mt-1 size-4 shrink-0"
                    />
                    <span className="min-w-0 space-y-0.5">
                      <span className="block text-sm font-medium text-foreground">
                        {option.label}
                      </span>
                      <span className="block text-xs leading-relaxed text-muted-foreground">
                        {option.key === 'Financial' && !canSendFinancialSeparately
                          ? 'يتاح بعد اعتماد العرض الفني.'
                          : option.description}
                      </span>
                    </span>
                  </label>
                )
              })}
            </div>
            {offerError && (
              <p
                role="alert"
                className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
              >
                {offerError}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              onClick={() => void handleConfirmOfferType()}
              disabled={
                !offerTypeChoice ||
                busy ||
                (offerTypeChoice === 'Financial' && !canSendFinancialSeparately)
              }
              loading={busyAction === 'offer-type'}
            >
              اعتماد النوع
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={closeOfferTypeDialog}
              disabled={busy}
            >
              إلغاء
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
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
    <ol dir="rtl" className="flex items-center gap-1.5" aria-label="مراحل سير العمل">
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
