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
          {items.map((request) => (
            <TableRow key={request.id}>
              <TableCell>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => openDrawer(request.id)}
                  aria-label={`عرض تفاصيل الطلب ${request.identifier}`}
                  className="h-10 px-2 font-mono text-sm font-bold text-primary focus-visible:ring-2 focus-visible:ring-primary"
                  dir="ltr"
                >
                  {request.identifier}
                </Button>
              </TableCell>
              <TableCell className="max-w-[360px]">
                <p className="truncate text-sm font-semibold">{request.title}</p>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  {request.clientName} · {request.plantName}
                </p>
                {request.reviewType && (
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {REVIEW_TYPE_LABELS[request.reviewType] ?? request.reviewType}
                  </p>
                )}
              </TableCell>
              <TableCell>{request.assignedEmployeeName ?? '—'}</TableCell>
              <TableCell><StatusBadge status={request.requestStatus} /></TableCell>
              <TableCell>{WORKFLOW_STATUS_META[request.workflowStatus].label}</TableCell>
              <TableCell>
                {activeTab === 'review' && request.requestStatus === 'Active' ? (
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" className="h-10 text-xs" onClick={() => onAction(request.id, 'approve')}>
                      موافقة
                    </Button>
                    <Button type="button" variant="outline" className="h-10 text-xs" onClick={() => onAction(request.id, 'changes-required')}>
                      طلب تعديلات
                    </Button>
                    <Button type="button" variant="destructive" className="h-10 text-xs" onClick={() => onAction(request.id, 'reject')}>
                      رفض
                    </Button>
                  </div>
                ) : (
                  <span className="text-xs text-muted-foreground">للاطلاع فقط</span>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      )}
    </Table>
  )
}
