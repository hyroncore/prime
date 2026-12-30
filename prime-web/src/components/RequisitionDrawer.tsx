import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowSquareOutIcon, PrinterIcon } from '@phosphor-icons/react'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetPanel,
  SheetTitle,
} from '@/components/ui/sheet'
import { useAttachmentPreview, isPreviewableAttachment } from '@/hooks/useAttachmentPreview'
import { useToast } from '@/hooks/use-toast'
import { api } from '@/lib/api'
import {
  formatBytes,
  formatDate,
  formatIdentifier,
  getWorkflowStatusLabel,
} from '@/lib/format'
import type { AttachmentDto } from '@/lib/types'
import { useAppStore } from '@/store'

export function RequisitionDrawer() {
  const navigate = useNavigate()
  const { toast } = useToast()
  const open = useAppStore((s) => s.drawerOpen)
  const close = useAppStore((s) => s.closeDrawer)
  const requisition = useAppStore((s) => s.activeRequisition)
  const [downloadingAttachmentId, setDownloadingAttachmentId] = useState<number | null>(null)
  const { isOpening: previewOpening, error: previewError, openPreview } = useAttachmentPreview()

  if (!requisition) return null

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

  return (
    <Sheet open={open} onOpenChange={(o) => !o && close()}>
      <SheetContent
        side="left"
        dir="rtl"
        closeProps={{ 'aria-label': 'إغلاق' }}
      >
        <SheetHeader className="gap-4">
          <div className="min-w-0 space-y-1 pe-10">
            <SheetTitle
              dir="ltr"
              className="text-start text-2xl font-semibold tabular-nums text-foreground"
            >
              {formatIdentifier(requisition.identifier)}
            </SheetTitle>
            <p
              dir="ltr"
              title={requisition.externalRef || undefined}
              className="truncate text-start text-sm tabular-nums text-[#6B7280]"
            >
              {requisition.externalRef || '—'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
            <StatusBadge status={requisition.requestStatus} />
            <p className="min-w-0 text-muted-foreground">
              مرحلة سير العمل:{' '}
              <span className="font-medium text-foreground">
                {getWorkflowStatusLabel(requisition.workflowStatus)}
              </span>
            </p>
          </div>

          <div className="-ms-2 flex flex-wrap items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              onClick={() => navigate(`/requisitions/${requisition.id}/print`)}
            >
              <PrinterIcon aria-hidden="true" />
              طباعة
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                close()
                navigate(`/requisitions/${requisition.id}`)
              }}
            >
              <ArrowSquareOutIcon aria-hidden="true" />
              فتح الصفحة الكاملة
            </Button>
          </div>
        </SheetHeader>

        <SheetPanel className="space-y-6">
          <section
            aria-labelledby="drawer-summary-heading"
            className="min-w-0 space-y-4"
          >
            <h2
              id="drawer-summary-heading"
              className="text-base font-semibold text-foreground"
            >
              الملخص
            </h2>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-2">
              <DrawerField label="العميل" value={requisition.clientName} />
              <DrawerField label="الجهة" value={requisition.clientCompanyName} />
              <DrawerField
                className="sm:col-span-2"
                label="القسم"
                value={`${requisition.sectorCode} - ${requisition.sectorName}`}
              />
            </dl>
          </section>

          <section
            aria-labelledby="drawer-dates-heading"
            className="min-w-0 space-y-4 border-t pt-6"
          >
            <h2
              id="drawer-dates-heading"
              className="text-base font-semibold text-foreground"
            >
              التواريخ
            </h2>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-2">
              <DrawerField
                label="تاريخ الاستلام"
                value={formatDate(requisition.receivedAt)}
              />
              <DrawerField
                label="تاريخ الاستحقاق"
                value={formatDate(requisition.dueDate)}
              />
              <DrawerField
                label="تاريخ الإنشاء"
                value={formatDate(requisition.createdAt)}
              />
            </dl>
          </section>

          <section
            aria-labelledby="drawer-request-heading"
            className="min-w-0 space-y-4 border-t pt-6"
          >
            <h2
              id="drawer-request-heading"
              className="text-base font-semibold text-foreground"
            >
              الطلب
            </h2>
            <dl className="grid grid-cols-1 gap-y-5">
              <DrawerField label="عنوان الطلب" value={requisition.title} />
              {requisition.clientNotes && (
                <DrawerField
                  label="ملاحظات العميل"
                  value={requisition.clientNotes}
                  valueClassName="whitespace-pre-line font-normal"
                />
              )}
            </dl>
          </section>

          {requisition.attachments && requisition.attachments.length > 0 && (
            <section
              aria-labelledby="drawer-attachments-heading"
              className="min-w-0 space-y-4 border-t pt-6"
            >
              <h2
                id="drawer-attachments-heading"
                className="text-base font-semibold text-foreground"
              >
                المرفقات
              </h2>
              {previewError && (
                <p role="alert" className="text-xs text-muted-foreground">
                  {previewError}
                </p>
              )}
              <div className="divide-y divide-border">
                {requisition.attachments.map((attachment) => (
                  <div key={attachment.id} className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleAttachmentDownload(attachment)}
                      disabled={downloadingAttachmentId !== null}
                      className="flex min-w-0 flex-1 items-center justify-between gap-3 rounded-md py-3 text-start transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-wait disabled:opacity-64"
                    >
                      <div className="min-w-0">
                        <p
                          dir="ltr"
                          className="truncate text-start text-sm font-medium text-foreground"
                        >
                          {attachment.fileName}
                        </p>
                        <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                          {formatBytes(attachment.sizeBytes)}
                        </p>
                      </div>
                      <span className="shrink-0 text-sm font-medium text-primary">
                        {downloadingAttachmentId === attachment.id ? 'جارٍ التحميل...' : 'تحميل'}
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
                  </div>
                ))}
              </div>
            </section>
          )}
        </SheetPanel>
      </SheetContent>
    </Sheet>
  )
}

function DrawerField({
  label,
  value,
  className,
  valueClassName,
}: {
  label: string
  value: string
  className?: string
  valueClassName?: string
}) {
  return (
    <div className={`min-w-0${className ? ` ${className}` : ''}`}>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd
        className={`mt-1 break-words text-sm font-medium leading-relaxed text-foreground${
          valueClassName ? ` ${valueClassName}` : ''
        }`}
      >
        {value}
      </dd>
    </div>
  )
}
