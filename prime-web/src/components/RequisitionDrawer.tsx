import { useNavigate } from 'react-router-dom'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetPanel,
  SheetTitle,
} from '@/components/ui/sheet'
import { api } from '@/lib/api'
import {
  formatBytes,
  formatDate,
  formatIdentifier,
  getListStatusLabel,
  OFFER_MODE_LABELS,
} from '@/lib/format'
import { useAppStore } from '@/store'

export function RequisitionDrawer() {
  const navigate = useNavigate()
  const open = useAppStore((s) => s.drawerOpen)
  const close = useAppStore((s) => s.closeDrawer)
  const requisition = useAppStore((s) => s.activeRequisition)

  if (!requisition) return null

  return (
    <Sheet open={open} onOpenChange={(o) => !o && close()}>
      <SheetContent side="left" dir="rtl">
        <SheetHeader>
          <div className="flex min-w-0 items-center gap-2 pe-10">
            <SheetTitle
              dir="ltr"
              className="font-mono tracking-tight"
            >
              {formatIdentifier(requisition.identifier)}
            </SheetTitle>
            <StatusBadge status={requisition.requestStatus} />
          </div>
          <p className="text-sm leading-relaxed">{requisition.title}</p>
          <p className="text-xs text-muted-foreground">
            حالة العرض: {getListStatusLabel(requisition.listStatus)}
          </p>
        </SheetHeader>

        <SheetPanel>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-3 text-sm">
            <DetailRow label="العميل" value={requisition.clientName} />
            <DetailRow label="الجهة" value={requisition.clientCompanyName} />
            <DetailRow
              label="القسم"
              value={`${requisition.sectorCode} - ${requisition.sectorName}`}
            />
            <DetailRow label="المرجع الخارجي" value={requisition.externalRef} />
            <DetailRow label="تاريخ الاستلام" value={formatDate(requisition.receivedAt)} />
            <DetailRow label="تاريخ الاستحقاق" value={formatDate(requisition.dueDate)} />
            {requisition.offerMode && (
              <DetailRow
                label="نوع العرض"
                value={OFFER_MODE_LABELS[requisition.offerMode] ?? requisition.offerMode}
              />
            )}
            {requisition.clientNotes && (
              <DetailRow
                label="ملاحظات العميل"
                value={requisition.clientNotes}
                valueClassName="whitespace-pre-line"
              />
            )}
            {requisition.attachments && requisition.attachments.filter((attachment) => attachment.clientPartResponseId == null).length > 0 && (
              <>
                <dt className="whitespace-nowrap text-muted-foreground">المرفقات</dt>
                <dd className="min-w-0">
                  <div className="divide-y divide-border">
                    {requisition.attachments.filter((attachment) => attachment.clientPartResponseId == null).map((attachment) => (
                      <a
                        key={attachment.id}
                        href={api.attachments.downloadUrl(attachment.id)}
                        className="flex items-center justify-between gap-3 rounded-md py-2.5 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <div className="min-w-0">
                          <p dir="ltr" className="truncate text-left text-xs">
                            {attachment.fileName}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {formatBytes(attachment.sizeBytes)}
                          </p>
                        </div>
                        <span className="shrink-0 text-[11px] font-medium text-primary">تحميل</span>
                      </a>
                    ))}
                  </div>
                </dd>
              </>
            )}
          </dl>
        </SheetPanel>

        <SheetFooter>
          <Button
            onClick={() => {
              close()
              navigate(`/requisitions/${requisition.id}`)
            }}
          >
            فتح الصفحة الكاملة
          </Button>
          <Button
            variant="outline"
            onClick={() => navigate(`/requisitions/${requisition.id}/print`)}
          >
            طباعة
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

function DetailRow({
  label,
  value,
  valueClassName,
}: {
  label: string
  value: string
  valueClassName?: string
}) {
  return (
    <>
      <dt className="whitespace-nowrap text-muted-foreground">{label}</dt>
      <dd className={`min-w-0 font-normal${valueClassName ? ` ${valueClassName}` : ''}`}>
        {value}
      </dd>
    </>
  )
}
