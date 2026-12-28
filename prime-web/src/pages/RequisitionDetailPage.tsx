import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowRightIcon, PencilSimpleIcon, PrinterIcon } from '@phosphor-icons/react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/StatusBadge'
import { api } from '@/lib/api'
import {
  AUDIT_ACTION_META,
  END_REASON_LABELS,
  formatBytes,
  formatDate,
  formatDateTime,
  getClientResponseStatusLabel,
  getListStatusLabel,
  getOfferVersionStatusLabel,
  getPartTypeLabel,
  getReviewReasonLabel,
  getWorkflowStatusLabel,
  OFFER_MODE_LABELS,
} from '@/lib/format'
import type { AttachmentDto, RequisitionDto } from '@/lib/types'
import { useAppStore } from '@/store'

export function RequisitionDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const requisitionId = Number(id)
  const user = useAppStore((state) => state.user)

  const [detail, setDetail] = useState<RequisitionDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const load = useCallback(async () => {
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

  useEffect(() => {
    void load()
  }, [load])

  if (loading) {
    return (
      <div dir="rtl" className="mx-auto w-full max-w-screen-xl space-y-6">
        <PageBreadcrumb />
        <Skeleton className="h-8 w-48 rounded-lg" />
        <Skeleton className="h-6 w-72 rounded-lg" />
        <Skeleton className="h-48 w-full rounded-lg" />
        <Skeleton className="h-48 w-full rounded-lg" />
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
              <Button type="button" variant="outline" onClick={() => void load()}>
                إعادة المحاولة
              </Button>
            )}
          </div>
        </Card>
      </div>
    )
  }

  const isActive = detail.requestStatus === 'Active'
  const canEdit =
    isActive &&
    (detail.createdById === user?.id ||
      (user?.role === 'Manager' && detail.responsibleManagerId === user?.id))
  const parts = detail.parts ?? []
  const rounds = detail.clientResponseRounds ?? []
  const auditLogs = detail.auditLogs ?? []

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
              <StatusBadge status={detail.listStatus} />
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
          </div>
        </div>
      </header>

      <section aria-labelledby="details-heading" className="space-y-4">
        <h2 id="details-heading" className="text-base font-semibold text-foreground">
          تفاصيل الطلب
        </h2>
        <Card>
          <dl className="grid grid-cols-1 gap-x-10 gap-y-3 p-5 sm:grid-cols-2 sm:p-6">
            <DetailField label="المرجع الخارجي" value={detail.externalRef} ltr />
            <DetailField label="القسم" value={`${detail.sectorCode} - ${detail.sectorName}`} />
            <DetailField label="تاريخ الاستلام" value={formatDate(detail.receivedAt)} numeric />
            <DetailField label="تاريخ الاستحقاق" value={formatDate(detail.dueDate)} numeric />
            <DetailField label="الموظف المسؤول" value={detail.assignedEmployeeName ?? '—'} />
            <DetailField label="تاريخ الإنشاء" value={formatDate(detail.createdAt)} numeric />
            <DetailField
              label="حالة العرض"
              value={getListStatusLabel(detail.listStatus)}
            />
            {detail.offerMode && (
              <DetailField
                label="نوع العرض"
                value={OFFER_MODE_LABELS[detail.offerMode] ?? detail.offerMode}
              />
            )}
            {detail.endReason && (
              <DetailField
                label="سبب الإغلاق"
                value={END_REASON_LABELS[detail.endReason] ?? detail.endReason}
              />
            )}
            {detail.endedAt && (
              <DetailField label="تاريخ الإغلاق" value={formatDateTime(detail.endedAt)} numeric />
            )}
          </dl>
          {detail.clientNotes && (
            <div className="space-y-1.5 border-t px-5 py-4 sm:px-6">
              <h3 className="text-sm font-medium text-foreground">ملاحظات العميل</h3>
              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">
                {detail.clientNotes}
              </p>
            </div>
          )}
        </Card>
      </section>

      <section aria-labelledby="offers-heading" className="space-y-4">
        <h2 id="offers-heading" className="text-base font-semibold text-foreground">
          العروض والنسخ
        </h2>
        {parts.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border bg-muted/30 px-3 py-6 text-center text-sm text-muted-foreground">
            لا توجد أجزاء عرض لهذا الطلب
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {parts.map((part) => (
              <Card key={part.id} className="min-w-0">
                <div className="space-y-4 p-5">
                  <h3 className="text-base font-semibold text-foreground">
                    {getPartTypeLabel(part.partType)}
                  </h3>
                  <div className="space-y-4">
                    {[...part.versions]
                      .sort((a, b) => b.versionNumber - a.versionNumber)
                      .map((version) => (
                        <article key={version.id} className="min-w-0 space-y-2 border-t pt-3 first:border-t-0 first:pt-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium">النسخة {version.versionNumber}</span>
                            <StatusBadge status={version.workflowStatus} />
                            {version.reviewReason && (
                              <span className="text-xs text-muted-foreground">
                                {getReviewReasonLabel(version.reviewReason)}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {getOfferVersionStatusLabel(version.workflowStatus)}
                            {version.createdAt ? ` · ${formatDateTime(version.createdAt)}` : ''}
                          </p>
                          {version.changeNote && (
                            <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">
                              {version.changeNote}
                            </p>
                          )}
                          {version.submittedNotes && (
                            <p className="whitespace-pre-wrap break-words text-xs text-muted-foreground">
                              ملاحظات الإرسال: {version.submittedNotes}
                            </p>
                          )}
                          {version.reviewNotes && (
                            <p className="whitespace-pre-wrap break-words text-xs text-muted-foreground">
                              ملاحظات المراجعة: {version.reviewNotes}
                            </p>
                          )}
                          {version.attachments.length > 0 && (
                            <AttachmentLinks attachments={version.attachments} />
                          )}
                        </article>
                      ))}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      {rounds.length > 0 && (
        <section aria-labelledby="client-responses-heading" className="space-y-4">
          <h2 id="client-responses-heading" className="text-base font-semibold text-foreground">
            ردود العميل
          </h2>
          <div className="space-y-4">
            {[...rounds]
              .sort((a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt))
              .map((round) => (
                <Card key={round.id} className="min-w-0">
                  <div className="space-y-3 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-foreground">
                        جولة رد العميل
                      </h3>
                      <time
                        className="text-xs text-muted-foreground tabular-nums"
                        dateTime={round.submittedAt}
                      >
                        {formatDateTime(round.submittedAt)}
                      </time>
                    </div>
                    {round.notes && (
                      <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">
                        {round.notes}
                      </p>
                    )}
                    <ul className="divide-y divide-border">
                      {round.responses.map((response) => (
                        <li key={response.id} className="space-y-2 py-3 first:pt-0 last:pb-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium">
                              {getPartTypeLabel(response.partType)} · النسخة {response.versionNumber}
                            </span>
                            <span className="text-xs font-medium text-foreground">
                              {getClientResponseStatusLabel(response.status)}
                            </span>
                            {response.responseDate && (
                              <time
                                className="text-xs text-muted-foreground tabular-nums"
                                dateTime={response.responseDate}
                              >
                                {formatDateTime(response.responseDate)}
                              </time>
                            )}
                          </div>
                          {response.comments && (
                            <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">
                              {response.comments}
                            </p>
                          )}
                          {response.recordedByName && (
                            <p className="text-xs text-muted-foreground">
                              سُجل بواسطة {response.recordedByName}
                            </p>
                          )}
                          {response.attachments.length > 0 && (
                            <AttachmentLinks attachments={response.attachments} />
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                </Card>
              ))}
          </div>
        </section>
      )}

      <section aria-labelledby="audit-heading" className="space-y-4">
        <h2 id="audit-heading" className="text-base font-semibold text-foreground">
          سجل التدقيق ({auditLogs.length})
        </h2>
        <Card>
          <div className="p-5">
            {auditLogs.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">لا توجد سجلات تدقيق</p>
            ) : (
              <ol className="space-y-4">
                {auditLogs.map((log) => {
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
                    <li key={log.id} className="relative border-s border-border ps-4 last:border-transparent">
                      <span
                        aria-hidden="true"
                        className={`absolute start-[-4px] top-1.5 h-2 w-2 rounded-full border ${actionMeta.tone}`}
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-medium text-foreground">{actionMeta.label}</p>
                        <time className="text-xs text-muted-foreground tabular-nums" dateTime={log.createdAt}>
                          {formatDateTime(log.createdAt)}
                        </time>
                      </div>
                      {transition && <p className="mt-1 text-sm text-muted-foreground">{transition}</p>}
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
            )}
          </div>
        </Card>
      </section>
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

function AttachmentLinks({ attachments }: { attachments: AttachmentDto[] }) {
  return (
    <ul className="space-y-1.5">
      {attachments.map((attachment) => (
        <li key={attachment.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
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
