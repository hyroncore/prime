import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api'
import { formatDate, formatDateTime, formatOfferReference, OFFER_PART_META } from '@/lib/format'
import type { OfferPartType, RequisitionDto } from '@/lib/types'

export function RequisitionPrintPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const requisitionId = Number(id)

  const [requisition, setRequisition] = useState<RequisitionDto | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!Number.isFinite(requisitionId)) {
      setError('طلب غير صالح')
      return
    }
    api.requisitions
      .detail(requisitionId)
      .then(setRequisition)
      .catch((e) => setError(e instanceof Error ? e.message : 'تعذر تحميل بيانات الطلب'))
  }, [requisitionId])

  if (error) {
    return (
      <div className="mx-auto max-w-md py-20 text-center">
        <p className="text-sm font-bold">{error}</p>
        <Button
          onClick={() => navigate('/requisitions')}
          className="mt-5 bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold"
        >
          العودة لقائمة الطلبات
        </Button>
      </div>
    )
  }

  if (!requisition) {
    return (
      <div className="mx-auto w-full max-w-2xl space-y-6">
        <Skeleton className="h-8 w-40 rounded-lg" />
        <Skeleton className="h-4 w-64 rounded-lg" />
        <div className="space-y-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-10 rounded-lg" />
          ))}
        </div>
      </div>
    )
  }

  const cells = [
    { label: 'العميل', value: requisition.clientName },
    { label: 'الجهة', value: requisition.clientCompanyName },
    { label: 'القسم', value: requisition.sectorName },
    { label: 'المرجع الخارجي', value: requisition.externalRef },
    { label: 'تاريخ استلام الطلب', value: formatDate(requisition.receivedAt) },
    { label: 'تاريخ الاستحقاق', value: formatDate(requisition.dueDate) },
    { label: 'تاريخ الإنشاء', value: formatDate(requisition.createdAt) },
  ]

  const latestOfferByPart = new Map<OfferPartType, string>()
  const roundsOldestFirst = [...(requisition.clientResponses ?? [])].sort(
    (first, second) =>
      Date.parse(first.submittedAt) - Date.parse(second.submittedAt) || first.id - second.id,
  )
  for (const round of roundsOldestFirst) {
    for (const response of round.responses ?? []) {
      const reference = formatOfferReference(response.offerNumber, response.offerRevision)
      if (reference) latestOfferByPart.set(response.partType, reference)
    }
  }
  const offerReferences = (['Technical', 'Financial'] as const)
    .map((partType) => {
      const reference = latestOfferByPart.get(partType)
      return reference
        ? { label: OFFER_PART_META[partType].label, reference }
        : null
    })
    .filter((item): item is { label: string; reference: string } => item !== null)

  return (
    <div
      dir="rtl"
      className="mx-auto w-full max-w-2xl print:px-10 print:pt-10 print:pb-16"
    >
      <div className="mb-8 flex items-center justify-between print:hidden">
        <p className="text-xs text-muted-foreground">
          معاينة المختصر — ستفتح نافذة الطباعة عند الضغط على طباعة
        </p>
        <div className="flex items-center gap-3">
          <Button
            onClick={() => window.print()}
            className="bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold"
          >
            طباعة
          </Button>
          <button
            onClick={() => navigate(`/requisitions/${requisitionId}`)}
            className="rounded-sm text-xs font-bold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            رجوع ←
          </button>
        </div>
      </div>

      <header className="mb-5 flex items-center justify-between border-b border-black/50 pb-3">
        <div className="text-start">
          <p className="text-sm text-black">مختصر طلب شراء</p>
          <p dir="ltr" className="mt-0.5 text-[10px] text-black">{requisition.identifier}</p>
        </div>
        <p className="text-xs text-black">Prime</p>
      </header>

      <div className="border-s border-t border-black/50">
        <div className="grid grid-cols-1 sm:grid-cols-2">
          {cells.map((cell) => (
            <div
              key={cell.label}
              className="border-e border-b border-black/50 px-3 py-2"
            >
              <p className="text-[10px] text-black">{cell.label}</p>
              <p
                dir={/^[A-Za-z0-9-]+$/.test(cell.value) ? 'ltr' : undefined}
                className="mt-0.5 text-[11px] text-black text-start"
              >
                {cell.value}
              </p>
            </div>
          ))}
        </div>

        <div className="border-e border-b border-black/50 px-3 py-2">
          <p className="text-[10px] text-black">عنوان الطلب</p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-black">{requisition.title}</p>
        </div>

        {requisition.clientNotes && (
          <div className="border-e border-b border-black/50 px-3 py-2">
            <p className="text-[10px] text-black">ملاحظات العميل</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-black">
              {requisition.clientNotes}
            </p>
          </div>
        )}

        {offerReferences.length > 0 && (
          <div className="border-e border-b border-black/50 px-3 py-2">
            <p className="text-[10px] text-black">أرقام العروض</p>
            <ul className="mt-1 space-y-1">
              {offerReferences.map((item) => (
                <li
                  key={item.label}
                  className="flex flex-wrap items-baseline gap-2 text-[11px] text-black"
                >
                  <span>{item.label}:</span>
                  <span dir="ltr" className="tabular-nums">
                    {item.reference}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <footer className="mt-8 flex justify-end">
        <div className="text-start">
          <p className="text-[10px] text-black">تاريخ الإصدار</p>
          <p className="mt-0.5 text-[11px] tabular-nums text-black">
            {formatDate(requisition.createdAt)}
          </p>
        </div>
      </footer>

      <p className="mt-6 text-[10px] text-muted-foreground print:hidden">
        وثيقة مختصرة صادرة عن نظام Prime — تم توليدها في {formatDateTime(new Date().toISOString())}
      </p>
    </div>
  )
}