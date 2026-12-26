import { useCallback, useEffect, useRef, useState } from 'react'
import { Field as FormFieldPrimitive } from '@base-ui/react/field'
import { useNavigate, useParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@base-ui/react/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/StatusBadge'
import { Select } from '@base-ui/react/select'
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
import { useAppStore } from '@/store/useAppStore'
import { useAuthStore } from '@/store/useAuthStore'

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
  const role = useAuthStore((s) => s.user?.role)
  const currentUserId = useAuthStore((s) => s.user?.id)
  const isAdmin = role === 'Admin'

  const { toast } = useToast()

  const successToast = (title: string) =>
    toast({
      title,
      className:
        'border-green-200 bg-green-50 text-green-800 dark:border-green-900 dark:bg-green-950/60 dark:text-green-300',
    })

  const [detail, setDetail] = useState<RequisitionDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [notes, setNotes] = useState('')
  const [responseType, setResponseType] = useState<Exclude<ClientResponseStatus, 'Pending'>>('Approved')
  const [responseDate, setResponseDate] = useState(() => {
    const now = new Date()
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset())
    return now.toISOString().slice(0, 16)
  })
  const [responseComments, setResponseComments] = useState('')
  const [responseFiles, setResponseFiles] = useState<File[]>([])
  const [responseAttachmentRoundId, setResponseAttachmentRoundId] = useState<number | null>(null)
  const [responseAttachmentError, setResponseAttachmentError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [statusError, setStatusError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const [attachmentsBusy, setAttachmentsBusy] = useState(false)
  const [attachmentErrors, setAttachmentErrors] = useState<string[]>([])
  const [confirmAttachmentDelete, setConfirmAttachmentDelete] = useState<AttachmentDto | null>(null)
  const [attachmentDeleting, setAttachmentDeleting] = useState(false)
  const [attachmentDeleteError, setAttachmentDeleteError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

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
    await load()
  }

  const handleAttachmentFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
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
      await load()
    } catch (e) {
      setAttachmentDeleteError(e instanceof Error ? e.message : 'حدث خطأ أثناء حذف المرفق')
    } finally {
      setAttachmentDeleting(false)
    }
  }

  const load = useCallback(async () => {
    if (!Number.isFinite(requisitionId)) {
      setLoadError('طلب غير صالح')
      setLoading(false)
      return
    }
    setLoading(true)
    setLoadError(null)
    try {
      setDetail(await api.requisitions.detail(requisitionId))
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'تعذر تحميل بيانات الطلب')
    } finally {
      setLoading(false)
    }
  }, [requisitionId])

  useEffect(() => {
    void load()
  }, [load])

  const handleWorkflowRequest = async (
    action: (notes: string) => Promise<unknown>,
    successMessage: string,
    errorMessage: string,
  ) => {
    if (!notes.trim()) {
      setStatusError('يرجى كتابة ملاحظات قبل تنفيذ الإجراء')
      return
    }
    setBusy(true)
    setStatusError(null)
    try {
      await action(notes.trim())
      setNotes('')
      await load()
      successToast(successMessage)
    } catch (e) {
      setStatusError(e instanceof Error ? e.message : errorMessage)
    } finally {
      setBusy(false)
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

  const handleRecordClientResponse = async () => {
    if (!responseDate) {
      setStatusError('يرجى تحديد تاريخ استلام رد العميل')
      return
    }

    setBusy(true)
    setStatusError(null)
    setResponseAttachmentError(null)
    try {
      const updated = await api.requisitions.recordClientResponse(
        requisitionId,
        responseType,
        new Date(responseDate).toISOString(),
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
      await load()
      successToast('تم تسجيل رد العميل')
    } catch (e) {
      setStatusError(e instanceof Error ? e.message : 'تعذر تسجيل رد العميل')
      await load()
    } finally {
      setBusy(false)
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

  const retryResponseAttachments = async (roundId: number) => {
    setBusy(true)
    try {
      const succeeded = await uploadResponseAttachments(roundId, responseFiles)
      await load()
      if (succeeded) successToast('تم رفع مرفقات الرد بنجاح')
    } finally {
      setBusy(false)
    }
  }

  if (loading) {
    return (
      <div dir="rtl" className="mx-auto w-full max-w-screen-xl space-y-6">
        <div className="space-y-2">
          <Skeleton className="h-5 w-40 rounded-lg" />
          <Skeleton className="h-8 w-56 rounded-lg" />
          <Skeleton className="h-4 w-64 rounded-lg" />
        </div>
        <Card>
          <CardContent className="grid gap-6 p-5 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 7 }).map((_, index) => (
              <div key={index} className="space-y-2">
                <Skeleton className="h-4 w-24 rounded" />
                <Skeleton className="h-5 w-36 rounded" />
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-4 p-5">
            <Skeleton className="h-5 w-32 rounded" />
            <Skeleton className="h-20 w-full rounded" />
          </CardContent>
        </Card>
      </div>
    )
  }

  if (loadError || !detail) {
    return (
      <div dir="rtl" className="mx-auto w-full max-w-screen-xl space-y-6">
        <Button
          type="button"
          variant="ghost"
          onClick={() => navigate('/requisitions')}
          className="min-h-11 px-2"
        >
          العودة إلى الطلبات
        </Button>
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <h1 className="text-lg font-bold">{loadError ?? 'الطلب غير موجود'}</h1>
            <p className="text-sm text-muted-foreground">
              قد يكون الطلب محذوفاً أو أن الرابط غير صحيح
            </p>
            {loadError && (
              <Button
                type="button"
                variant="outline"
                onClick={() => void load()}
                className="min-h-11"
              >
                إعادة المحاولة
              </Button>
            )}
          </CardContent>
        </Card>
      </div>
    )
  }

  const isOwner = detail.createdById === currentUserId
  const isResponsibleManager = detail.responsibleManagerId === currentUserId
  const isActive = detail.requestStatus === 'Active'
  const isManagerReviewer = role === 'Admin' || (role === 'Manager' && isResponsibleManager)
  const clientResponseRounds = detail.clientResponses ?? []
  const requisitionAttachments = (detail.attachments ?? []).filter(
    (attachment) => attachment.clientResponseRoundId == null,
  )
  const latestResponse = clientResponseRounds
    .slice()
    .sort((a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt))[0]
  const hasRequestedChanges =
    latestResponse?.status === 'ChangesRequested' ||
    detail.auditLogs?.some((log) => log.action === 'ReviewChangesRequired') === true
  const currentWorkflowIndex = WORKFLOW_STAGES.indexOf(detail.workflowStatus)
  const canSubmitInitialReview = role === 'User' && isOwner && isActive && detail.workflowStatus === 'Draft'
  const canReview = isManagerReviewer && isActive && detail.workflowStatus === 'InReview'
  const canSubmitToClient =
    role === 'User' && isOwner && isActive && detail.workflowStatus === 'InProgress' &&
    clientResponseRounds.length === 0 && !hasRequestedChanges
  const canSubmitRevisedWork =
    role === 'User' && isOwner && isActive && detail.workflowStatus === 'InProgress' &&
    hasRequestedChanges
  const canRecordResponse =
    role === 'User' && isOwner && isActive && detail.workflowStatus === 'SentToClient' &&
    latestResponse?.status === 'Pending'
  const canComplete =
    role === 'User' && isOwner && isActive && detail.workflowStatus === 'SentToClient' &&
    (latestResponse?.status === 'Approved' || latestResponse?.status === 'Rejected')
  const canCancel = role === 'Manager' && isResponsibleManager && isActive
  const canEdit =
    (isAdmin || isOwner || (role === 'Manager' && isResponsibleManager)) &&
    isActive &&
    (detail.workflowStatus === 'Draft' || detail.workflowStatus === 'InProgress')
  const canDelete =
    role === 'Manager' && isResponsibleManager && isActive && detail.workflowStatus === 'Draft'
  const hasWorkflowAction =
    canSubmitInitialReview || canReview || canSubmitToClient || canSubmitRevisedWork ||
    canRecordResponse || canComplete || canCancel

  return (
    <div dir="rtl" className="mx-auto w-full max-w-screen-xl space-y-6">
      <Button
        type="button"
        variant="ghost"
        onClick={() => navigate('/requisitions')}
        className="min-h-11 px-2"
      >
        العودة إلى الطلبات
      </Button>

      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 dir="ltr" className="text-2xl font-semibold tracking-tight">
              {detail.identifier}
            </h1>
            <StatusBadge status={detail.requestStatus} />
            <span className="text-sm font-medium text-muted-foreground">
              {WORKFLOW_STATUS_META[detail.workflowStatus].label}
            </span>
          </div>
          <p className="text-base font-medium">{detail.title}</p>
          <p className="text-sm text-muted-foreground">
            {detail.clientName} · {detail.plantName}
          </p>
          <p className="text-xs text-muted-foreground">
            الموظف المسؤول: {detail.assignedEmployeeName ?? '—'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => navigate(`/requisitions/${detail.id}/print`)}
            className="min-h-11"
          >
            طباعة
          </Button>
          {canEdit && (
            <Button
              type="button"
              variant="outline"
              onClick={() => navigate(`/requisitions/${detail.id}/edit`)}
              className="min-h-11"
            >
              تعديل
            </Button>
          )}
          {canDelete && (
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                setDeleteError(null)
                setConfirmDelete(true)
              }}
              className="min-h-11"
            >
              حذف الطلب
            </Button>
          )}
        </div>
      </header>

      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-sm font-bold">تقدم سير العمل</CardTitle>
        </CardHeader>
        <CardContent className="border-t pt-5">
          {detail.workflowStatus === 'InReview' && detail.reviewType && (
            <p className="mb-4 rounded-md bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
              نوع المراجعة: {REVIEW_TYPE_LABELS[detail.reviewType]}
            </p>
          )}
          <ol className="grid gap-3 sm:grid-cols-5" aria-label="مراحل سير العمل">
            {WORKFLOW_STAGES.map((stage, index) => {
              const isComplete = index < currentWorkflowIndex
              const isCurrent = index === currentWorkflowIndex
              return (
                <li
                  key={stage}
                  aria-current={isCurrent ? 'step' : undefined}
                  className={`flex items-center gap-2 text-sm ${
                    isCurrent ? 'font-semibold text-primary' : 'text-muted-foreground'
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs ${
                      isCurrent
                        ? 'border-primary bg-primary text-primary-foreground'
                        : isComplete
                          ? 'border-primary/40 bg-primary/10 text-primary'
                          : 'border-border bg-muted'
                    }`}
                  >
                    {isComplete ? '✓' : index + 1}
                  </span>
                  {WORKFLOW_STATUS_META[stage].label}
                </li>
              )
            })}
          </ol>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-sm font-bold">الإجراء التالي</CardTitle>
        </CardHeader>
        <CardContent className="border-t pt-5">
          <p className="text-sm leading-relaxed">
            {getNextRequiredAction(detail, latestResponse, hasRequestedChanges)}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-sm font-bold">معلومات الطلب</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-x-6 gap-y-5 border-t pt-5 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="المرجع الخارجي" value={detail.externalRef} />
          <Field label="تاريخ الاستلام" value={formatDate(detail.receivedAt)} />
          <Field label="تاريخ الاستحقاق" value={formatDate(detail.dueDate)} />
          <Field label="الموظف المسؤول" value={detail.assignedEmployeeName ?? '—'} />
          <Field label="العميل" value={detail.clientName} />
          <Field label="المصنع" value={`${detail.plantName} [${detail.plantShortCode}]`} />
          <Field label="القسم" value={`${detail.sectorCode} - ${detail.sectorName}`} />
          <Field label="تاريخ الإنشاء" value={formatDate(detail.createdAt)} />
          <Field label="آخر تحديث" value={formatDate(detail.updatedAt ?? detail.createdAt)} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-sm font-bold">تفاصيل الطلب</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5 border-t pt-5">
          <section aria-labelledby="requisition-title">
            <h2 id="requisition-title" className="mb-2 text-xs font-bold text-muted-foreground">
              عنوان الطلب
            </h2>
            <p className="text-sm font-semibold leading-relaxed">{detail.title}</p>
          </section>
          {detail.clientNotes && (
            <section aria-labelledby="client-notes-title" className="border-t pt-5">
              <h2 id="client-notes-title" className="mb-2 text-xs font-bold text-muted-foreground">
                ملاحظات العميل
              </h2>
              <p className="text-sm leading-relaxed">{detail.clientNotes}</p>
            </section>
          )}
        </CardContent>
      </Card>

      {clientResponseRounds.length > 0 && (
        <Card id="client-response-history">
          <CardHeader className="pb-4">
            <CardTitle className="text-sm font-bold">ردود العميل وسجل المراسلات</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5 border-t pt-5">
            {responseAttachmentRoundId === null && responseFiles.length > 0 && responseAttachmentError && (
              <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                {responseAttachmentError}
              </p>
            )}
            {[...clientResponseRounds]
              .sort((a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt))
              .map((response, index) => (
                <section key={response.id} className={index > 0 ? 'border-t pt-5' : ''}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold">
                      الجولة {clientResponseRounds.length - index} · {CLIENT_RESPONSE_LABELS[response.status]}
                    </h2>
                    <time className="text-xs text-muted-foreground" dateTime={response.responseDate ?? response.submittedAt}>
                      {response.responseDate ? formatDateTime(response.responseDate) : `أُرسل ${formatDateTime(response.submittedAt)}`}
                    </time>
                  </div>
                  {response.comments && (
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
                      {response.comments}
                    </p>
                  )}
                  {response.recordedByName && response.responseDate && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      سُجل يدوياً بواسطة {response.recordedByName}
                    </p>
                  )}
                  {response.attachments.length > 0 && (
                    <ul className="mt-3 space-y-2">
                      {response.attachments.map((attachment) => (
                        <li key={attachment.id}>
                          <a
                            href={api.attachments.downloadUrl(attachment.id)}
                            className="text-sm text-primary hover:underline"
                          >
                            {attachment.fileName}
                          </a>
                          <span className="ms-2 text-xs text-muted-foreground">
                            {formatBytes(attachment.sizeBytes)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {isOwner && role === 'User' && responseAttachmentRoundId === response.id && responseFiles.length > 0 && (
                    <div role="alert" className="mt-4 space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                      <p className="text-sm text-destructive">
                        تم تسجيل الرد، لكن تعذر رفع بعض المرفقات. يمكنك إعادة المحاولة دون تسجيل الرد مرة أخرى.
                      </p>
                      {responseAttachmentError && (
                        <p className="text-xs text-muted-foreground">{responseAttachmentError}</p>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => void retryResponseAttachments(response.id)}
                        disabled={busy}
                        className="min-h-11"
                      >
                        إعادة رفع المرفقات ({responseFiles.length})
                      </Button>
                    </div>
                  )}
                </section>
              ))}
          </CardContent>
        </Card>
      )}

      <Card id="attachments">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0 pb-4">
          <div className="flex items-center gap-2">
            <CardTitle className="text-sm font-bold">ملفات الطلب والمستندات الداعمة</CardTitle>
            <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-xs font-semibold tabular-nums">
              {requisitionAttachments.length}
            </span>
          </div>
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
            className="min-h-11"
          >
            {attachmentsBusy ? 'جارٍ الرفع...' : 'إضافة ملفات'}
          </Button>
        </CardHeader>
        <CardContent className="border-t pt-5" aria-busy={attachmentsBusy}>
          <div
            {...dropzone.handlers}
            className={`rounded-lg border-2 border-dashed p-4 transition-colors ${
              dropzone.isDragOver ? 'border-primary bg-primary/5' : 'border-border'
            }`}
          >
            <p className="mb-4 text-sm text-muted-foreground">
              اسحب الملفات وأفلتها هنا أو استخدم زر «إضافة ملفات»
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
                    <li key={attachment.id} className="flex flex-wrap items-center gap-3 py-3">
                      <a
                        href={api.attachments.downloadUrl(attachment.id)}
                        dir="ltr"
                        className="min-w-0 flex-1 rounded-sm text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span className="block truncate text-sm font-semibold hover:text-primary">
                          {attachment.fileName}
                        </span>
                        <span className="mt-0.5 block text-xs text-muted-foreground tabular-nums">
                          {formatBytes(attachment.sizeBytes)} · {formatDate(attachment.uploadedAt)}
                        </span>
                      </a>
                      <a
                        href={api.attachments.downloadUrl(attachment.id)}
                        className="min-h-11 rounded-sm px-2 py-2 text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        تحميل
                      </a>
                      {isAdmin && (
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => {
                            setAttachmentDeleteError(null)
                            setConfirmAttachmentDelete(attachment)
                          }}
                          className="min-h-11 text-destructive hover:text-destructive"
                        >
                          حذف
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
                <p className="mt-3 border-t pt-3 text-xs text-muted-foreground tabular-nums">
                  إجمالي {requisitionAttachments.length} مرفق ·{' '}
                  {formatBytes(
                    requisitionAttachments.reduce((sum, attachment) => sum + attachment.sizeBytes, 0)
                  )}
                </p>
              </>
            ) : (
              <p className="rounded-lg border border-dashed border-border bg-muted/30 px-3 py-8 text-center text-sm text-muted-foreground">
                لا توجد مرفقات لهذا الطلب
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      {hasWorkflowAction && (
        <Card id="client-response">
          <CardHeader className="pb-4">
            <CardTitle className="text-sm font-bold">إجراء الطلب</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 border-t pt-5">
            {canReview && detail.reviewType && (
              <p className="text-sm text-muted-foreground">
                نوع المراجعة: {REVIEW_TYPE_LABELS[detail.reviewType]}
              </p>
            )}
            {(canSubmitInitialReview || canReview || canSubmitToClient || canSubmitRevisedWork || canComplete || canCancel) && (
              <div className="space-y-2">
                <Label htmlFor="status-change-notes">ملاحظات الإجراء</Label>
                <FormFieldPrimitive.Control
                  id="status-change-notes"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="أضف ملاحظات موجزة للإجراء"
                  disabled={busy}
                  aria-invalid={Boolean(statusError)}
                  aria-describedby={statusError ? 'status-change-error' : undefined}
                  render={<textarea rows={4} />}
                />
              </div>
            )}

            {canRecordResponse && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="client-response-type">رد العميل</Label>
                  <Select.Root
                    value={responseType}
                    onValueChange={(value) => setResponseType(value as Exclude<ClientResponseStatus, 'Pending'>)}
                    itemToStringLabel={(value) => ({
                      Approved: 'موافقة',
                      Rejected: 'رفض',
                      ChangesRequested: 'طلب تغييرات',
                    })[value] ?? String(value ?? '')}
                  >
                    <Select.Trigger id="client-response-type" data-slot="base-select-trigger" className="min-h-11">
                      <Select.Value />
                    </Select.Trigger>
                    <Select.Portal>
                      <Select.Positioner sideOffset={4}>
                        <Select.Popup data-slot="base-select-popup">
                          <Select.List data-slot="base-select-list">
                            <Select.Item value="Approved" data-slot="base-select-item">
                              <Select.ItemText>موافقة</Select.ItemText>
                            </Select.Item>
                            <Select.Item value="Rejected" data-slot="base-select-item">
                              <Select.ItemText>رفض</Select.ItemText>
                            </Select.Item>
                            <Select.Item value="ChangesRequested" data-slot="base-select-item">
                              <Select.ItemText>طلب تغييرات</Select.ItemText>
                            </Select.Item>
                          </Select.List>
                        </Select.Popup>
                      </Select.Positioner>
                    </Select.Portal>
                  </Select.Root>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="client-response-date">تاريخ استلام الرد</Label>
                  <Input
                    id="client-response-date"
                    type="datetime-local"
                    value={responseDate}
                    onChange={(event) => setResponseDate(event.target.value)}
                    disabled={busy}
                    className="min-h-11"
                  />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="client-response-comments">تعليقات العميل</Label>
                  <FormFieldPrimitive.Control
                    id="client-response-comments"
                    value={responseComments}
                    onChange={(event) => setResponseComments(event.target.value)}
                    disabled={busy}
                    render={<textarea rows={3} />}
                  />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="client-response-files">مرفقات الرد (اختياري)</Label>
                  <Input
                    id="client-response-files"
                    type="file"
                    multiple
                    onChange={(event) => setResponseFiles(Array.from(event.target.files ?? []))}
                    disabled={busy}
                    className="min-h-11"
                  />
                </div>
              </div>
            )}

            {statusError && (
              <p id="status-change-error" role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                {statusError}
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              {canSubmitInitialReview && (
                <Button
                  type="button"
                  onClick={() => void handleWorkflowRequest(
                    (message) => api.requisitions.submitForReview(requisitionId, message),
                    'تم إرسال الطلب للمراجعة الأولية',
                    'تعذر إرسال الطلب للمراجعة',
                  )}
                  disabled={busy}
                  className="min-h-11"
                >
                  إرسال للمراجعة
                </Button>
              )}
              {canReview && (
                <>
                  <Button
                    type="button"
                    onClick={() => void handleWorkflowRequest(
                      (message) => api.requisitions.workflow.review(requisitionId, 'approve', message),
                      'تم اعتماد المراجعة',
                      'تعذر اعتماد المراجعة',
                    )}
                    disabled={busy}
                    className="min-h-11"
                  >
                    موافقة
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void handleWorkflowRequest(
                      (message) => api.requisitions.workflow.review(requisitionId, 'changes-required', message),
                      'تم إرسال الطلب للتعديل',
                      'تعذر طلب التعديلات',
                    )}
                    disabled={busy}
                    className="min-h-11"
                  >
                    طلب تعديلات
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    onClick={() => void handleWorkflowRequest(
                      (message) => api.requisitions.workflow.review(requisitionId, 'reject', message),
                      'تم رفض الطلب وإلغاؤه',
                      'تعذر رفض الطلب',
                    )}
                    disabled={busy}
                    className="min-h-11"
                  >
                    رفض
                  </Button>
                </>
              )}
              {canSubmitToClient && (
                <Button
                  type="button"
                  onClick={() => void handleWorkflowRequest(
                    (message) => api.requisitions.submitToClient(requisitionId, message),
                    'تم تسجيل إرسال الطلب إلى العميل',
                    'تعذر إرسال الطلب إلى العميل',
                  )}
                  disabled={busy}
                  className="min-h-11"
                >
                  تسجيل الإرسال للعميل
                </Button>
              )}
              {canSubmitRevisedWork && (
                <Button
                  type="button"
                  onClick={() => void handleWorkflowRequest(
                    (message) => api.requisitions.submitRevisedWork(requisitionId, message),
                    'تم إرسال العمل المعدل للمراجعة',
                    'تعذر إرسال العمل للمراجعة',
                  )}
                  disabled={busy}
                  className="min-h-11"
                >
                  إرسال العمل المعدل للمراجعة
                </Button>
              )}
              {canRecordResponse && (
                <Button
                  type="button"
                  onClick={() => void handleRecordClientResponse()}
                  disabled={busy}
                  className="min-h-11"
                >
                  {busy ? 'جارٍ التسجيل...' : 'تسجيل رد العميل'}
                </Button>
              )}
              {canComplete && (
                <Button
                  type="button"
                  onClick={() => void handleWorkflowRequest(
                    (message) => api.requisitions.complete(requisitionId, message),
                    'تم إكمال الطلب',
                    'تعذر إكمال الطلب',
                  )}
                  disabled={busy}
                  className="min-h-11"
                >
                  إكمال الطلب
                </Button>
              )}
              {canCancel && (
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => void handleWorkflowRequest(
                    (message) => api.requisitions.cancel(requisitionId, message),
                    'تم إلغاء الطلب',
                    'تعذر إلغاء الطلب',
                  )}
                  disabled={busy}
                  className="min-h-11"
                >
                  إلغاء الطلب
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-sm font-bold">سجل العمليات والتدقيق</CardTitle>
        </CardHeader>
        <CardContent className="border-t pt-5">
          {detail.auditLogs && detail.auditLogs.length > 0 ? (
            <ol className="space-y-5">
              {detail.auditLogs.map((log) => {
                const actionMeta = AUDIT_ACTION_META[log.action] ?? {
                  label: log.action,
                  tone: 'bg-muted text-muted-foreground border-border',
                }
                return (
                  <li key={log.id} className="relative border-s border-border ps-4 last:border-transparent">
                    <span
                      aria-hidden="true"
                      className={`absolute start-0 top-1.5 h-2 w-2 -translate-x-1/2 rounded-full border ${actionMeta.tone}`}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold">{actionMeta.label}</p>
                      <time dateTime={log.createdAt} className="text-xs text-muted-foreground tabular-nums">
                        {formatDateTime(log.createdAt)}
                      </time>
                    </div>
                    {(log.statusFrom || log.statusTo) && (
                      <p className="mt-1 text-sm text-muted-foreground">
                        {log.statusFrom && getWorkflowStatusLabel(log.statusFrom)}
                        {log.statusFrom && log.statusTo && ' ← '}
                        {log.statusTo && getWorkflowStatusLabel(log.statusTo)}
                      </p>
                    )}
                    {log.actorDisplayName && (
                      <p className="mt-1 text-xs text-muted-foreground">بواسطة {log.actorDisplayName}</p>
                    )}
                    {log.notes && (
                      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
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
        </CardContent>
      </Card>

      <AlertDialog open={confirmDelete} onOpenChange={(open) => !open && setConfirmDelete(false)}>
        <AlertDialogContent className="max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle>تأكيد حذف الطلب</AlertDialogTitle>
              <AlertDialogDescription>
              هل أنت متأكد من حذف الطلب{' '}
              <span className="font-bold text-foreground">{detail.identifier}</span>؟ سيتم حذف جميع
              سجلاته نهائياً.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError && (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {deleteError}
            </p>
          )}
          <AlertDialogFooter>
            <Button
              type="button"
              variant="destructive"
              onClick={handleDelete}
              disabled={deleting}
              className="min-h-11"
            >
              {deleting ? 'جارٍ الحذف...' : 'حذف'}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmDelete(false)}
              disabled={deleting}
              className="min-h-11"
            >
              إلغاء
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
              <span dir="ltr" className="font-bold text-foreground">
                {confirmAttachmentDelete?.fileName}
              </span>
              ؟ لا يمكن التراجع عن هذا الإجراء.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {attachmentDeleteError && (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {attachmentDeleteError}
            </p>
          )}
          <AlertDialogFooter>
            <Button
              type="button"
              variant="destructive"
              onClick={handleAttachmentDelete}
              disabled={attachmentDeleting}
              className="min-h-11"
            >
              {attachmentDeleting ? 'جارٍ الحذف...' : 'حذف'}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmAttachmentDelete(null)}
              disabled={attachmentDeleting}
              className="min-h-11"
            >
              إلغاء
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] font-bold text-muted-foreground tracking-wide">{label}</p>
      <p className="mt-0.5 text-sm font-bold">{value}</p>
    </div>
  )
}
