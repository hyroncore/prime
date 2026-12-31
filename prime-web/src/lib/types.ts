export type RequestStatus = 'Active' | 'Completed' | 'Cancelled' | 'Archived'
export type WorkflowStatus =
  | 'Draft'
  | 'InReview'
  | 'InProgress'
  | 'SentToClient'
  | 'ApprovedByClient'
  | 'UnderSupply'
  | 'Supplied'
export type RequisitionReviewType = 'InitialReview' | 'ClientChangesReview' | 'RevisedWorkReview'
export type OfferType = 'Combined' | 'Separate'
export type OfferPartType = 'Technical' | 'Financial'
export type ClientResponseStatus =
  | 'Pending'
  | 'Approved'
  | 'Rejected'
  | 'ChangesRequested'
  | 'DiscountRequested'
export type ClientResponseDecision = Exclude<ClientResponseStatus, 'Pending'>

export interface AuditLogDto {
  id: number
  action: string
  statusFrom: string | null
  statusTo: string | null
  notes: string | null
  createdAt: string
  reviewType?: RequisitionReviewType | null
  actorUserId?: number | null
  actorDisplayName?: string | null
  offerReference?: string | null
}

export interface AttachmentDto {
  id: number
  requisitionId: number
  fileName: string
  contentType: string
  sizeBytes: number
  uploadedAt: string
  clientResponseRoundId?: number | null
  partType?: OfferPartType | null
}

export interface ClientPartResponseDto {
  id: number
  clientResponseRoundId: number
  partType: OfferPartType
  status: ClientResponseStatus
  submissionNotes: string | null
  responseDate: string | null
  comments: string | null
  recordedById: number | null
  recordedByName: string | null
  recordedAt: string | null
  offerNumber?: string | null
  offerRevision?: number | null
}

export interface ClientResponseRoundDto {
  id: number
  status: ClientResponseStatus
  submittedAt: string
  submittedById: number | null
  submittedByName: string | null
  responseDate: string | null
  comments: string | null
  recordedById: number | null
  recordedByName: string | null
  attachments: AttachmentDto[]
  responses?: ClientPartResponseDto[] | null
}

export interface RequisitionDto {
  id: number
  identifier: string
  externalRef: string
  clientId: number
  clientName: string
  clientCompanyName: string
  sectorCode: string
  sectorName: string
  title: string
  dueDate: string
  requestStatus: RequestStatus
  workflowStatus: WorkflowStatus
  reviewType: RequisitionReviewType | null
  clientNotes: string | null
  createdAt: string
  receivedAt: string
  updatedAt?: string | null
  auditLogs?: AuditLogDto[]
  attachments?: AttachmentDto[]
  createdById?: number | null
  assignedEmployeeName?: string | null
  responsibleManagerId?: number | null
  clientResponses?: ClientResponseRoundDto[]
  completedAt?: string | null
  cancelledAt?: string | null
  offerType?: OfferType | null
}

export interface SubmitToClientRequest {
  notes?: string | null
  technicalNotes?: string | null
  financialNotes?: string | null
}

export interface OfferDraftDto {
  id: number
  requisitionId: number
  partType: OfferPartType
  notes: string | null
}

export interface OfferWorkspaceDto {
  drafts: OfferDraftDto[]
  expectedTechnicalNumber: string | null
  expectedFinancialNumber: string | null
}

export interface RecordClientResponseRequest {
  responseType: ClientResponseDecision
  responseDate: string
  comments?: string | null
  partType?: OfferPartType | null
}

export interface PagedResultDto<T> {
  items: T[]
  totalCount: number
  page: number
  pageSize: number
}

export interface ClientDto {
  id: number
  name: string
  companyName: string
  isActive: boolean
  primaryContactName: string | null
  primaryContactPhone: string | null
  email: string | null
  createdAt: string
  openRequisitions: number
  totalRequisitions: number
  wonCount: number
  lostCount: number
  winRate: number
}

export interface SectorDto {
  code: string
  nameArabic: string
}

export interface UrgentRequisitionDto {
  id: number
  identifier: string
  title: string
  clientName: string
  clientCompanyName: string
  dueDate: string
  status: WorkflowStatus
  daysLeft: number
  nextAction?: string | null
}

export interface UserRecentActivityDto {
  id: number
  requisitionId: number
  identifier: string
  action: string
  statusFrom: string | null
  statusTo: string | null
  notes: string | null
  createdAt: string
  actorDisplayName: string | null
}

export interface RequisitionStatsDto {
  totalCount: number
  openCount: number
  overdueCount: number
  wonCount: number
  lostCount: number
  winRate: number
}

export interface SectorBreakdownDto {
  sectorCode: string
  sectorName: string
  total: number
  open: number
}

export interface ClientBreakdownDto {
  clientId: number
  clientName: string
  total: number
  open: number
  won: number
}

export interface RecentUserDto {
  id: number
  username: string
  displayName: string
  role: string
  isActive: boolean
  lastLoginAt: string | null
}

export interface TopClientDto {
  id: number
  name: string
  totalRequisitions: number
  wonCount: number
}

export interface AdminDashboardStatsDto {
  totalUsers: number
  activeUsers: number
  inactiveUsers: number
  adminCount: number
  managerCount: number
  userCount: number
  totalClients: number
  activeClients: number
  recentUsers: RecentUserDto[]
  topClients: TopClientDto[]
}

export interface DashboardStatsDto {
  openCount: number
  newCount: number
  reviewCount: number
  processingCount: number
  overdueCount: number
  submittedCount: number
  archivedCount: number
  wonCount: number
  lostCount: number
  cancelledCount: number
  totalCount: number
  winRate: number
  overdueRequisitions: UrgentRequisitionDto[]
  sectorBreakdown: SectorBreakdownDto[]
  clientBreakdown: ClientBreakdownDto[]
  totalUsers: number
  activeUsers: number
  totalClients: number
  activeClients: number
  recentUsers: RecentUserDto[]
  topClients: TopClientDto[]
}

export interface CreateRequisitionRequest {
  externalRef: string
  clientId: number
  sectorCode: string
  title: string
  dueDate: string
  receivedAt?: string
  clientNotes?: string | null
}

export interface UpdateRequisitionRequest {
  externalRef: string
  clientId: number
  sectorCode: string
  title: string
  dueDate: string
  receivedAt?: string
  clientNotes?: string | null
}

export interface CreateClientRequest {
  name: string
  companyName: string
  isActive?: boolean
  primaryContactName?: string | null
  primaryContactPhone?: string | null
  email?: string | null
}

export interface UpdateClientRequest {
  name: string
  companyName: string
  isActive?: boolean | null
  primaryContactName?: string | null
  primaryContactPhone?: string | null
  email?: string | null
}

export interface NotificationDto {
  id: number
  requisitionId: number | null
  identifier: string | null
  type: string
  title: string
  message: string
  createdAt: string
  readAt: string | null
}

export interface NotificationsListDto {
  items: NotificationDto[]
  unreadCount: number
}

export interface PermissionDto {
  id: number
  key: string
  description: string
  category: string
}

export interface PermissionCellDto {
  permissionId: number
  permissionKey: string
  isGranted: boolean
}

export interface RolePermissionDto {
  role: string
  permissions: PermissionCellDto[]
}

export interface PermissionMatrixDto {
  roles: RolePermissionDto[]
  permissions: PermissionDto[]
}

export interface UpdatePermissionsRequest {
  permissions: PermissionCellDto[]
}

export interface UserDashboardStatsDto {
  myActiveRequisitions: number
  myDrafts: number
  awaitingReview: number
  awaitingClientResponse: number
  reviseCount: number
  overdueCount: number
  wonCount: number
  lostCount: number
  winRate: number
  actionRequired: UrgentRequisitionDto[]
}

export interface TeamMemberStatsDto {
  userId: number
  displayName: string
  openRequisitions: number
  reviseCount: number
  submittedCount: number
  wonCount: number
  winRate: number
}

export interface ManagerDashboardStatsDto {
  teamVolume: number
  pendingReview: number
  teamWinRate: number
  wonCount: number
  lostCount: number
  teamPerformance: TeamMemberStatsDto[]
  pendingReviews: UrgentRequisitionDto[]
}

export interface TableCountsDto {
  users: number
  activeUsers: number
  clients: number
  requisitions: number
  auditLogs: number
  attachments: number
  clientResponseRounds: number
  notifications: number
  permissions: number
  requisitionSequences: number
  rolePermissions: number
  userPermissions: number
  backupRecords: number
}

export interface SystemHealthDto {
  status: string
  databaseProvider: string
  databaseLatencyMs: number
  databaseError: string | null
  serverUptime: string
  environment: string
  tableCounts: TableCountsDto
  lastBackupAt: string | null
  lastBackupNote: string | null
  checkedAt: string
  serverStartedAt: string
}

export interface BackupHistoryDto {
  id: number
  createdAt: string
  createdById: number | null
  notes: string
  fileSize: number
}

export interface BackupHistoryResponseDto {
  totalCount: number
  items: BackupHistoryDto[]
}

export type UserRole = 'Admin' | 'Manager' | 'User'

export interface UserDto {
  id: number
  username: string
  displayName: string
  role: UserRole
  isActive: boolean
  createdAt: string
  lastLoginAt: string | null
  managerId: number | null
}

export interface LoginRequest {
  username: string
  password: string
}

export interface LoginResponse {
  token: string
  user: UserDto
}

export interface ChangePasswordRequest {
  currentPassword: string
  newPassword: string
}

export interface CreateUserRequest {
  username: string
  displayName: string
  role: UserRole
  initialPassword: string
  isActive?: boolean
  managerId?: number | null
}

export interface UpdateUserRequest {
  displayName: string
  role: UserRole
  isActive: boolean
  managerId?: number | null
}

export interface ResetPasswordRequest {
  newPassword: string
}

export interface WorkflowCountsDto {
  review: number
  internal: number
  archive: number
}
