import { Badge } from '@/components/ui/badge'
import { REQUEST_STATUS_META, WORKFLOW_STATUS_META } from '@/lib/format'
import type { RequestStatus, WorkflowStatus } from '@/lib/types'

export function StatusBadge({ status }: { status: RequestStatus | WorkflowStatus }) {
  if (status in REQUEST_STATUS_META) {
    const meta = REQUEST_STATUS_META[status as RequestStatus]
    return (
      <Badge variant="outline" className={`rounded-full py-0 ${meta.badgeClass}`}>
        {meta.label}
      </Badge>
    )
  }

  return <span>{WORKFLOW_STATUS_META[status as WorkflowStatus]?.label ?? status}</span>
}
