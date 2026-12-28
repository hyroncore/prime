import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { StatusBadge } from '@/components/StatusBadge'
import {
  getOfferVersionStatusLabel,
  getPartTypeLabel,
  getPendingReviewVersions,
  getReviewReasonLabel,
} from '@/lib/format'
import { useAppStore } from '@/store'
import type { OfferPartType, RequisitionDto } from '@/lib/types'
import type { TabKey, WorkflowActionType } from './workflowTypes'

interface WorkflowTableProps {
  items: RequisitionDto[]
  activeTab: TabKey
  onAction: (
    id: number,
    partType: OfferPartType,
    versionId: number,
    action: WorkflowActionType,
  ) => void
  loading: boolean
}

const headers = ['المعرف', 'الطلب', 'الموظف المسؤول', 'حالة الطلب', 'حالة العرض', 'الإجراءات'] as const

export function WorkflowTable({ items, activeTab, onAction, loading }: WorkflowTableProps) {
  const openDrawer = useAppStore((state) => state.openDrawer)

  return (
    <Table className="min-w-[900px]" aria-busy={loading}>
      <TableCaption className="sr-only">طلبات سير العمل وإجراءاتها</TableCaption>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          {headers.map((header) => (
            <TableHead key={header} scope="col">{header}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      {loading ? (
        <TableBody>
          {Array.from({ length: 5 }).map((_, index) => (
            <TableRow key={index}>
              {headers.map((header) => (
                <TableCell key={header} className="py-4">
                  <Skeleton className="h-4 w-24 rounded" />
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      ) : (
        <TableBody>
          {items.map((request) => {
            const pendingVersions = getPendingReviewVersions(request)
            return (
            <TableRow key={request.id}>
              <TableCell>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => openDrawer(request.id)}
                  aria-label={`عرض تفاصيل الطلب ${request.identifier}`}
                  className="font-mono font-semibold text-primary"
                  dir="ltr"
                >
                  {request.identifier}
                </Button>
              </TableCell>
              <TableCell className="max-w-[360px]">
                <p className="truncate text-sm font-semibold">{request.title}</p>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  {request.clientName} · {request.clientCompanyName}
                </p>
              </TableCell>
              <TableCell>{request.assignedEmployeeName ?? '—'}</TableCell>
              <TableCell><StatusBadge status={request.requestStatus} /></TableCell>
              <TableCell>
                <div className="flex flex-col items-start gap-1">
                  <StatusBadge status={request.listStatus} />
                  {pendingVersions.map(({ partType, version }) => (
                    <span key={version.id} className="text-xs text-muted-foreground">
                      {getPartTypeLabel(partType)} · النسخة {version.versionNumber} ·{' '}
                      {getOfferVersionStatusLabel(version.workflowStatus)}
                      {version.reviewReason ? ` · ${getReviewReasonLabel(version.reviewReason)}` : ''}
                    </span>
                  ))}
                </div>
              </TableCell>
              <TableCell>
                {activeTab === 'review' && request.requestStatus === 'Active' && pendingVersions.length > 0 ? (
                  <div className="flex flex-col gap-2">
                    {pendingVersions.map(({ partType, version }) => (
                      <div key={version.id} className="flex flex-wrap items-center gap-2">
                        <span className="text-xs text-muted-foreground">
                          {getPartTypeLabel(partType)}
                        </span>
                        {version.workflowStatus === 'InReview' && (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => onAction(request.id, partType, version.id, 'approve')}
                            >
                              موافقة
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => onAction(request.id, partType, version.id, 'changes-required')}
                            >
                              طلب تعديلات
                            </Button>
                          </>
                        )}
                        {version.workflowStatus === 'NeedsReview' && (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => onAction(request.id, partType, version.id, 'confirm-unchanged')}
                            >
                              تأكيد عدم التغيير
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => onAction(request.id, partType, version.id, 'changes-required')}
                            >
                              طلب تعديلات
                            </Button>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <span className="text-xs text-muted-foreground">للاطلاع فقط</span>
                )}
              </TableCell>
            </TableRow>
            )
          })}
        </TableBody>
      )}
    </Table>
  )
}
