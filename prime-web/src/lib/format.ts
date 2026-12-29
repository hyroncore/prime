import type {
  ClientResponseStatus,
  OfferListStatus,
  OfferPartDto,
  OfferPartType,
  OfferPartVersionDto,
  OfferVersionStatus,
  RequestStatus,
  RequisitionDto,
  UserRole,
} from './types'

export function requisitionsPageLabel(role?: UserRole | null): string {
  return role === 'User' ? 'طلباتي' : 'طلبات الشراء'
}

export function formatIdentifier(identifier: string): string {
  return identifier.trim().toUpperCase()
}

export const SECTORS: { code: string; nameArabic: string }[] = [
  { code: '01', nameArabic: 'الكهرباء والتحكم الآلي' },
  { code: '02', nameArabic: 'الميكانيكا ونقل الحركة والهيدروليك' },
  { code: '03', nameArabic: 'الحراريات والعوازل الحرارية' },
  { code: '04', nameArabic: 'المسبوكات والبطانات المعدنية' },
  { code: '05', nameArabic: 'المغذيات وأنظمة نقل المواد السائبة' },
  { code: '06', nameArabic: 'أدوات الورش والمواد الاستهلاكية' },
  { code: '07', nameArabic: 'المصفيات والأنظمة البيئية' },
  { code: '08', nameArabic: 'الزيوت والكيماويات ومواد التشغيل' },
  { code: '09', nameArabic: 'التهوية وأنظمة التبريد' },
  { code: '10', nameArabic: 'الآليات والمعدات الثقيلة' },
]

export const REQUEST_STATUS_META: Record<
  RequestStatus,
  { label: string; badgeClass: string }
> = {
  Active: {
    label: 'نشط',
    badgeClass: 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300',
  },
  Completed: {
    label: 'مكتمل',
    badgeClass: 'border-green-200 bg-green-50 text-green-700 dark:border-green-900 dark:bg-green-950/40 dark:text-green-300',
  },
  Cancelled: {
    label: 'ملغي',
    badgeClass: 'border-muted bg-muted text-muted-foreground',
  },
}

export const OFFER_LIST_STATUS_META: Record<
  OfferListStatus,
  { label: string; badgeClass: string }
> = {
  ClientRejected: {
    label: 'مرفوض من العميل',
    badgeClass: 'border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300',
  },
  Cancelled: {
    label: 'ملغي',
    badgeClass: 'border-muted bg-muted text-muted-foreground',
  },
  Completed: {
    label: 'مكتمل',
    badgeClass: 'border-green-200 bg-green-50 text-green-700 dark:border-green-900 dark:bg-green-950/40 dark:text-green-300',
  },
  NeedsFinancialReview: {
    label: 'بانتظار مراجعة مالية',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300',
  },
  InManagerReview: {
    label: 'قيد مراجعة المدير',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300',
  },
  WaitingForEmployee: {
    label: 'بانتظار الموظف',
    badgeClass: 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300',
  },
  ReadyToSend: {
    label: 'جاهز للإرسال',
    badgeClass: 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-300',
  },
  WaitingForClient: {
    label: 'بانتظار رد العميل',
    badgeClass: 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300',
  },
  Processing: {
    label: 'قيد المعالجة',
    badgeClass: 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300',
  },
}

export const OFFER_VERSION_STATUS_META: Record<
  OfferVersionStatus,
  { label: string; badgeClass: string }
> = {
  Draft: {
    label: 'مسودة',
    badgeClass:
      'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-300',
  },
  InReview: {
    label: 'قيد المراجعة',
    badgeClass:
      'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300',
  },
  Approved: {
    label: 'معتمدة',
    badgeClass:
      'border-green-200 bg-green-50 text-green-700 dark:border-green-900 dark:bg-green-950/40 dark:text-green-300',
  },
  ChangesRequested: {
    label: 'تعديلات مطلوبة',
    badgeClass:
      'border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-900 dark:bg-orange-950/40 dark:text-orange-300',
  },
  NeedsReview: {
    label: 'تحتاج مراجعة',
    badgeClass:
      'border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-300',
  },
}

export const CLIENT_RESPONSE_STATUS_LABELS: Record<ClientResponseStatus, string> = {
  Pending: 'بانتظار رد العميل',
  Approved: 'موافقة',
  ChangesRequested: 'طلب تغييرات',
  DiscountRequested: 'طلب خصم',
  Rejected: 'رفض',
  Superseded: 'مستبدل',
}

export const PART_TYPE_LABELS: Record<OfferPartType, string> = {
  Technical: 'العرض الفني',
  Financial: 'العرض المالي',
}

export const OFFER_MODE_LABELS: Record<string, string> = {
  Combined: 'عرض مجمّع',
  Split: 'عرض مقسّم',
}

export const END_REASON_LABELS: Record<string, string> = {
  Completed: 'مكتمل',
  ManagerCancelled: 'ملغي بواسطة المدير',
  ClientRejected: 'مرفوض من العميل',
}

export const REVIEW_REASON_LABELS: Record<string, string> = {
  Initial: 'مراجعة أولية',
  ClientChanges: 'مراجعة تغييرات العميل',
  DiscountRequested: 'مراجعة طلب الخصم',
  RevisedWork: 'مراجعة العمل المعدل',
  TechnicalChange: 'مراجعة التغيير الفني',
  FinancialRevision: 'مراجعة التعديل المالي',
  InitialReview: 'مراجعة أولية',
  ClientChangesReview: 'مراجعة تغييرات العميل',
  RevisedWorkReview: 'مراجعة العمل المعدل',
}

const LEGACY_STATUS_LABELS: Record<string, string> = {
  InProgress: 'قيد المعالجة',
  SentToClient: 'مرسل إلى العميل',
  Archived: 'مؤرشف',
}

export const STATUS_META = OFFER_LIST_STATUS_META

export function getListStatusLabel(status?: string | null) {
  if (!status) return '—'
  return OFFER_LIST_STATUS_META[status as OfferListStatus]?.label ?? status
}

export function getOfferVersionStatusLabel(status?: string | null) {
  if (!status) return '—'
  return OFFER_VERSION_STATUS_META[status as OfferVersionStatus]?.label ?? status
}

export function getClientResponseStatusLabel(status?: string | null) {
  if (!status) return '—'
  return CLIENT_RESPONSE_STATUS_LABELS[status as ClientResponseStatus] ?? status
}

export function getPartTypeLabel(partType?: string | null) {
  if (!partType) return ''
  return PART_TYPE_LABELS[partType as OfferPartType] ?? partType
}

export function getReviewReasonLabel(reason?: string | null) {
  if (!reason) return ''
  return REVIEW_REASON_LABELS[reason] ?? reason
}

export function getWorkflowStatusLabel(status: string) {
  if (status in REQUEST_STATUS_META) return REQUEST_STATUS_META[status as RequestStatus].label
  if (status in OFFER_LIST_STATUS_META) return OFFER_LIST_STATUS_META[status as OfferListStatus].label
  if (status in OFFER_VERSION_STATUS_META) {
    return OFFER_VERSION_STATUS_META[status as OfferVersionStatus].label
  }
  if (status in CLIENT_RESPONSE_STATUS_LABELS) {
    return CLIENT_RESPONSE_STATUS_LABELS[status as ClientResponseStatus]
  }
  if (status in REVIEW_REASON_LABELS) return REVIEW_REASON_LABELS[status]
  if (status in OFFER_MODE_LABELS) return OFFER_MODE_LABELS[status]
  if (status in END_REASON_LABELS) return END_REASON_LABELS[status]
  return LEGACY_STATUS_LABELS[status] ?? status
}

export function getCurrentVersion(part?: OfferPartDto | null): OfferPartVersionDto | undefined {
  if (!part || part.versions.length === 0) return undefined
  return part.versions.reduce((current, version) =>
    version.versionNumber > current.versionNumber ? version : current,
  )
}

export function getDefaultDraftVersionId(requisition: RequisitionDto): number | undefined {
  const candidates = (requisition.parts ?? [])
    .map((part) => ({ part, version: getCurrentVersion(part) }))
    .filter(({ version }) => version?.workflowStatus === 'Draft')
  const preferred =
    candidates.find(({ part }) => part.partType === 'Technical') ?? candidates[0]
  return preferred?.version?.id
}

export function getPendingReviewVersions(requisition: RequisitionDto) {
  return (requisition.parts ?? []).flatMap((part) => {
    const version = getCurrentVersion(part)
    if (!version) return []
    if (version.workflowStatus !== 'InReview' && version.workflowStatus !== 'NeedsReview') {
      return []
    }
    return [{ partType: part.partType, version }]
  })
}

export const STATUS_OPTIONS = Object.entries(REQUEST_STATUS_META).map(([value, meta]) => ({
  value: value as RequestStatus,
  label: meta.label,
}))

export const LIST_STATUS_OPTIONS = Object.entries(OFFER_LIST_STATUS_META).map(
  ([value, meta]) => ({ value: value as OfferListStatus, label: meta.label }),
)

export const AUDIT_ACTION_META: Record<string, { label: string; tone: string }> = {
  Created: { label: 'إنشاء الطلب', tone: 'bg-blue-100 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-800' },
  Updated: { label: 'تعديل البيانات', tone: 'bg-sky-100 dark:bg-sky-950/40 text-sky-700 dark:text-sky-400 border-sky-200 dark:border-sky-800' },
  ReviewSubmitted: { label: 'إرسال للمراجعة', tone: 'bg-blue-100 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-800' },
  ReviewApproved: { label: 'موافقة المدير', tone: 'bg-green-100 dark:bg-green-950/40 text-green-700 dark:text-green-400 border-green-200 dark:border-green-800' },
  ReviewChangesRequired: { label: 'تعديلات مطلوبة من المدير', tone: 'bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800' },
  ReviewRejected: { label: 'رفض المدير الطلب', tone: 'bg-red-100 dark:bg-red-950/40 text-red-700 dark:text-red-400 border-red-200 dark:border-red-800' },
  RevisedWorkSubmittedForReview: { label: 'إرسال العمل المعدل للمراجعة', tone: 'bg-blue-100 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-800' },
  SubmittedToClient: { label: 'إرسال إلى العميل', tone: 'bg-blue-100 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-800' },
  ClientResponseApproved: { label: 'تسجيل موافقة العميل', tone: 'bg-green-100 dark:bg-green-950/40 text-green-700 dark:text-green-400 border-green-200 dark:border-green-800' },
  ClientResponseRejected: { label: 'تسجيل رفض العميل', tone: 'bg-red-100 dark:bg-red-950/40 text-red-700 dark:text-red-400 border-red-200 dark:border-red-800' },
  ClientResponseChangesRequested: { label: 'تسجيل طلب تغييرات من العميل', tone: 'bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800' },
  RequestCompleted: { label: 'إكمال الطلب', tone: 'bg-green-100 dark:bg-green-950/40 text-green-700 dark:text-green-400 border-green-200 dark:border-green-800' },
  RequestCancelled: { label: 'إلغاء الطلب', tone: 'bg-muted text-muted-foreground border-border' },
  Archived: { label: 'أرشفة الطلب', tone: 'bg-muted text-muted-foreground border-border' },
  AttachmentAdded: { label: 'إضافة مرفق', tone: 'bg-muted text-muted-foreground border-border' },
  ClientResponseAttachmentAdded: { label: 'إرفاق مستند لرد العميل', tone: 'bg-muted text-muted-foreground border-border' },
  VersionCreated: { label: 'إنشاء نسخة جديدة', tone: 'bg-blue-100 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-800' },
  VersionUpdated: { label: 'تحديث المسودة', tone: 'bg-sky-100 dark:bg-sky-950/40 text-sky-700 dark:text-sky-400 border-sky-200 dark:border-sky-800' },
  VersionSubmittedForReview: { label: 'إرسال نسخة للمراجعة', tone: 'bg-blue-100 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-800' },
  VersionApproved: { label: 'اعتماد النسخة', tone: 'bg-green-100 dark:bg-green-950/40 text-green-700 dark:text-green-400 border-green-200 dark:border-green-800' },
  VersionChangesRequested: { label: 'طلب تعديلات على النسخة', tone: 'bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800' },
  FinancialUnchangedConfirmed: { label: 'تأكيد بقاء العرض المالي دون تغيير', tone: 'bg-green-100 dark:bg-green-950/40 text-green-700 dark:text-green-400 border-green-200 dark:border-green-800' },
  ResubmittedToClient: { label: 'إعادة الإرسال إلى العميل', tone: 'bg-blue-100 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-800' },
  ClientResponseDiscountRequested: { label: 'تسجيل طلب خصم من العميل', tone: 'bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800' },
}

export function formatDate(iso: string): string {
  try {
    const d = new Date(iso)
    const year = d.getFullYear()
    const month = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  } catch {
    return iso
  }
}

export function toDateKey(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export const ATTACHMENT_MAX_SIZE = 10 * 1024 * 1024

export const ATTACHMENT_ALLOWED_EXTENSIONS = [
  '.pdf', '.jpg', '.jpeg', '.png', '.gif', '.webp',
  '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx',
  '.zip', '.rar', '.7z', '.dwg', '.dxf', '.txt', '.csv',
]

export function validateAttachment(file: File): string | null {
  const extension = file.name.toLowerCase().split('.').pop()
  if (!extension || !ATTACHMENT_ALLOWED_EXTENSIONS.includes(`.${extension}`)) {
    return `الملف "${file.name}" بامتداد غير مسموح به`
  }
  if (file.size > ATTACHMENT_MAX_SIZE) {
    return `الملف "${file.name}" يتجاوز الحد الأقصى (10 م.ب)`
  }
  return null
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 بايت'
  const units = ['بايت', 'ك.ب', 'م.ب', 'ج.ب']
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const value = bytes / 1024 ** index
  return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`
}

export function formatDateShort(iso: string): string {
  try {
    const d = new Date(iso)
    const year = d.getFullYear()
    const month = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  } catch {
    return iso
  }
}

export function formatDateTime(iso: string): string {
  try {
    const d = new Date(iso)
    const year = d.getFullYear()
    const month = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    const hour = String(d.getHours()).padStart(2, '0')
    const minute = String(d.getMinutes()).padStart(2, '0')
    return `${year}-${month}-${day} ${hour}:${minute}`
  } catch {
    return iso
  }
}

export function formatRelativeTime(iso: string): string {
  try {
    const diffMs = Date.now() - new Date(iso).getTime()
    const minutes = Math.floor(diffMs / 60000)
    if (minutes < 1) return 'الآن'
    if (minutes < 60) return `قبل ${minutes} دقيقة`
    const hours = Math.floor(minutes / 60)
    if (hours < 24) return `قبل ${hours} ساعة`
    const days = Math.floor(hours / 24)
    if (days < 30) return `قبل ${days} يوم`
    const months = Math.floor(days / 30)
    return `قبل ${months} شهر`
  } catch {
    return iso
  }
}

export const NOTIFICATION_META: Record<string, { label: string; tone: string }> = {
  DueSoon: {
    label: 'قريب الاستحقاق',
    tone: 'bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800',
  },
  Overdue: {
    label: 'متأخر',
    tone: 'bg-red-100 dark:bg-red-950/40 text-red-700 dark:text-red-400 border-red-200 dark:border-red-800',
  },
  SubmittedFollowUp: {
    label: 'متابعة',
    tone: 'bg-blue-100 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-800',
  },
}

export function getUrgencyMeta(daysLeft: number): { label: string; className: string } {
  if (daysLeft < 0) {
    return {
      label: 'متأخر',
      className:
        'bg-red-100 dark:bg-red-950/40 text-red-700 dark:text-red-400 border-red-200 dark:border-red-800',
    }
  }
  if (daysLeft <= 1) {
    return {
      label: 'خلال 24 ساعة',
      className:
        'bg-red-100 dark:bg-red-950/40 text-red-700 dark:text-red-400 border-red-200 dark:border-red-800',
    }
  }
  if (daysLeft <= 3) {
    return {
      label: 'خلال 3 أيام',
      className:
        'bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800',
    }
  }
  return {
    label: 'خلال ' + daysLeft + ' أيام',
    className:
      'bg-gray-100 dark:bg-gray-900/40 text-gray-700 dark:text-gray-400 border-gray-200 dark:border-gray-700',
  }
}
