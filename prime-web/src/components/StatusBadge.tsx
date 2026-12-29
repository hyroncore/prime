import { Badge } from '@/components/ui/badge'
import {
  CLIENT_RESPONSE_STATUS_META,
  REQUEST_STATUS_META,
  WORKFLOW_STATUS_META,
} from '@/lib/format'
import type { ClientResponseStatus, RequestStatus, WorkflowStatus } from '@/lib/types'

export function StatusBadge({
  status,
}: {
  status: RequestStatus | WorkflowStatus | ClientResponseStatus
}) {
  if (status in REQUEST_STATUS_META) {
    const meta = REQUEST_STATUS_META[status as RequestStatus]
    return (
      <Badge variant="outline" className={`rounded-full py-0 ${meta.badgeClass}`}>
        {meta.label}
      </Badge>
    )
  }

  if (status in CLIENT_RESPONSE_STATUS_META) {
    const meta = CLIENT_RESPONSE_STATUS_META[status as ClientResponseStatus]
    return (
      <Badge variant="outline" className={`rounded-full py-0 ${meta.badgeClass}`}>
        {meta.label}
      </Badge>
    )
  }

  return <span>{WORKFLOW_STATUS_META[status as WorkflowStatus]?.label ?? status}</span>
}
