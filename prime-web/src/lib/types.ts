export type RequestStatus = 'Active' | 'Completed' | 'Cancelled'
export type WorkflowStatus = 'Draft' | 'InReview' | 'InProgress' | 'SentToClient' | 'Archived'
export type RequisitionReviewType = 'InitialReview' | 'ClientChangesReview' | 'RevisedWorkReview'
export type ClientResponseStatus = 'Pending' | 'Approved' | 'Rejected' | 'ChangesRequested'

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
}

export interface AttachmentDto {
  id: number
  requisitionId: number
  fileName: string
  contentType: string
  sizeBytes: number
  uploadedAt: string
  clientResponseRoundId?: number | null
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
}

export interface RequisitionDto {
  id: number
  identifier: string
  externalRef: string
  plantId: number
  plantName: string
  plantShortCode: string
  clientId: number
  clientName: string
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
}

export interface PagedResultDto<T> {
  items: T[]
  totalCount: number
  page: number
  pageSize: number
}

export interface PlantDto {
  id: number
  clientId: number
  clientName: string
  plantName: string
  shortCode: string
}

export interface PlantDetailDto {
  id: number
  plantName: string
  shortCode: string
  clientId: number
  clientName: string
  clientContactName: string | null
  clientContactPhone: string | null
  openRequisitions: number
  totalRequisitions: number
  wonCount: number
  lostCount: number
  winRate: number
}

export interface ClientDto {
  id: number
  name: string
  code: string
  type: string | null
  primaryContactName: string | null
  primaryContactPhone: string | null
  createdAt: string
  plants: PlantDto[]
  openRequisitions: number
  totalWon: number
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
  plantName: string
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
  totalPlants: number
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
  plantId: number
  sectorCode: string
  title: string
  dueDate: string
  receivedAt?: string
  clientNotes?: string | null
}

export interface UpdateRequisitionRequest {
  externalRef: string
  plantId: number
  sectorCode: string
  title: string
  dueDate: string
  receivedAt?: string
  clientNotes?: string | null
}

export interface CreateClientRequest {
  name: string
  code: string
  type?: string | null
  primaryContactName?: string | null
  primaryContactPhone?: string | null
  plants?: { plantName: string; shortCode: string }[]
}

export interface UpdateClientRequest {
  name: string
  code: string
  type?: string | null
  primaryContactName?: string | null
  primaryContactPhone?: string | null
}

export interface UpdatePlantRequest {
  plantName: string
  shortCode: string
  clientId: number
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
  plants: number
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