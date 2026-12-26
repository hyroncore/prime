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
import { WORKFLOW_STATUS_META } from '@/lib/format'
import { useAppStore } from '@/store/useAppStore'
import type { RequisitionDto } from '@/lib/types'
import type { TabKey, WorkflowActionType } from './workflowTypes'

interface WorkflowTableProps {
  items: RequisitionDto[]
  activeTab: TabKey
  onAction: (id: number, action: WorkflowActionType) => void
  loading: boolean
}

const headers = ['المعرف', 'الطلب', 'الموظف المسؤول', 'حالة الطلب', 'سير العمل', 'الإجراءات'] as const

const REVIEW_TYPE_LABELS: Record<string, string> = {
  InitialReview: 'مراجعة أولية',
  ClientChangesReview: 'مراجعة تغييرات العميل',
  RevisedWorkReview: 'مراجعة العمل المعدل',
}

export function WorkflowTable({ items, activeTab, onAction, loading }: WorkflowTableProps) {
  const openDrawer = useAppStore((state) => state.openDrawer)

  return (
    <Table aria-busy={loading}>
      <TableCaption className="sr-only">طلبات سير العمل وإجراءاتها</TableCaption>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          {headers.map((header) => (
            <TableHead
              key={header}
              scope="col"
              className={
                header === 'الموظف المسؤول' || header === 'سير العمل'
                  ? 'table-col-secondary'
                  : undefined
              }
            >
              {header}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      {loading ? (
        <TableBody>
          {Array.from({ length: 5 }).map((_, index) => (
            <TableRow key={index}>
              {headers.map((header) => (
                <TableCell key={header}>
                  <Skeleton className="h-4 w-24 rounded" />
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      ) : (
        <TableBody>
          {items.map((request) => (
            <TableRow key={request.id}>
              <TableCell className="table-cell-primary">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => openDrawer(request.id)}
                  aria-label={`عرض تفاصيل الطلب ${request.identifier}`}
                  className="font-mono font-bold text-primary focus-visible:ring-2 focus-visible:ring-primary"
                  dir="ltr"
                >
                  {request.identifier}
                </Button>
              </TableCell>
              <TableCell className="max-w-[360px]">
                <p className="truncate font-semibold">{request.title}</p>
                <p className="mt-0.5 truncate text-muted-foreground">
                  {request.clientName} · {request.plantName}
                </p>
                {request.reviewType && (
                  <p className="mt-0.5 text-muted-foreground">
                    {REVIEW_TYPE_LABELS[request.reviewType] ?? request.reviewType}
                  </p>
                )}
              </TableCell>
              <TableCell className="table-col-secondary">{request.assignedEmployeeName ?? '—'}</TableCell>
              <TableCell><StatusBadge status={request.requestStatus} /></TableCell>
              <TableCell className="table-col-secondary text-muted-foreground">{WORKFLOW_STATUS_META[request.workflowStatus].label}</TableCell>
              <TableCell>
                {activeTab === 'review' && request.requestStatus === 'Active' ? (
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" onClick={() => onAction(request.id, 'approve')}>
                      موافقة
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => onAction(request.id, 'changes-required')}>
                      طلب تعديلات
                    </Button>
                    <Button type="button" size="sm" variant="destructive" onClick={() => onAction(request.id, 'reject')}>
                      رفض
                    </Button>
                  </div>
                ) : (
                  <span className="text-muted-foreground">للاطلاع فقط</span>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      )}
    </Table>
  )
}
