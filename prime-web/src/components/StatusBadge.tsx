import { Badge } from '@/components/ui/badge'
import {
  OFFER_LIST_STATUS_META,
  OFFER_VERSION_STATUS_META,
  REQUEST_STATUS_META,
} from '@/lib/format'
import type {
  OfferListStatus,
  OfferVersionStatus,
  RequestStatus,
} from '@/lib/types'

export function StatusBadge({
  status,
}: {
  status: RequestStatus | OfferListStatus | OfferVersionStatus
}) {
  if (status in REQUEST_STATUS_META) {
    const meta = REQUEST_STATUS_META[status as RequestStatus]
    return (
      <Badge variant="outline" className={`rounded-full py-0 ${meta.badgeClass}`}>
        {meta.label}
      </Badge>
    )
  }

  if (status in OFFER_LIST_STATUS_META) {
    const meta = OFFER_LIST_STATUS_META[status as OfferListStatus]
    return (
      <Badge variant="outline" className={`rounded-full py-0 ${meta.badgeClass}`}>
        {meta.label}
      </Badge>
    )
  }

  const versionMeta = OFFER_VERSION_STATUS_META[status as OfferVersionStatus]
  if (versionMeta) {
    return (
      <Badge variant="outline" className={`rounded-full py-0 ${versionMeta.badgeClass}`}>
        {versionMeta.label}
      </Badge>
    )
  }

  return <span>{status}</span>
}
