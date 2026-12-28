export type TabKey = 'review' | 'archive'

export type WorkflowActionType = 'approve' | 'confirm-unchanged' | 'changes-required'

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
  'confirm-unchanged': { label: 'تأكيد عدم التغيير', variant: 'default' },
  'changes-required': { label: 'طلب تعديلات', variant: 'outline' },
}

export const EMPTY_MESSAGES: Record<TabKey, string> = {
  review: 'لا توجد طلبات بانتظار مراجعتك',
  archive: 'لا توجد طلبات في الأرشيف',
}
