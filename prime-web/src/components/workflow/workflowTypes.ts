export type TabKey = 'review' | 'archive'

export type WorkflowActionType = 'approve' | 'changes-required' | 'reject'

export interface WorkflowFilters {
  search: string
  clientId: number | null
  sectorCode: string | null
  from: string | null
  to: string | null
}

export interface WorkflowCounts {
  review: number
  archive: number
}

export const TABS: { key: TabKey; label: string }[] = [
  { key: 'review', label: 'قيد المراجعة' },
  { key: 'archive', label: 'الأرشيف' },
]

export const ACTION_LABELS: Record<
  WorkflowActionType,
  { label: string; variant: 'default' | 'destructive' | 'outline' }
> = {
  approve: { label: 'موافقة', variant: 'default' },
  'changes-required': { label: 'طلب تعديلات', variant: 'outline' },
  reject: { label: 'رفض', variant: 'destructive' },
}

export const EMPTY_MESSAGES: Record<TabKey, string> = {
  review: 'لا توجد طلبات بانتظار مراجعتك',
  archive: 'لا توجد طلبات في الأرشيف',
}
