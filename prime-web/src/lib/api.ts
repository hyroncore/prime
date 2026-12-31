import { AUTH_TOKEN_KEY, clearPersistedAuth } from '@/store/persistence'
import type {
  AdminDashboardStatsDto,
  AttachmentDto,
  BackupHistoryResponseDto,
  ChangePasswordRequest,
  ClientDto,
  CreateClientRequest,
  CreateRequisitionRequest,
  CreateUserRequest,
  DashboardStatsDto,
  LoginRequest,
  LoginResponse,
  ManagerDashboardStatsDto,
  NotificationsListDto,
  PermissionMatrixDto,
  OfferPartType,
  OfferType,
  OfferWorkspaceDto,
  PagedResultDto,
  RecordClientResponseRequest,
  RequisitionDto,
  RequisitionStatsDto,
  ResetPasswordRequest,
  SubmitToClientRequest,
  SectorDto,
  SystemHealthDto,
  UpdateClientRequest,
  UpdatePermissionsRequest,
  UpdateRequisitionRequest,
  UpdateUserRequest,
  UserRecentActivityDto,
  UserDashboardStatsDto,
  UserDto,
  WorkflowCountsDto,
} from './types'

const BASE_URL = import.meta.env.VITE_API_URL ?? '/api'

export { AUTH_TOKEN_KEY }

function getToken(): string | null {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY)
  } catch {
    return null
  }
}

function clearSession() {
  clearPersistedAuth()
  window.location.assign('/login')
}

async function request<T>(path: string, options?: RequestInit & { responseType?: 'blob' }): Promise<T> {
  const isFormData = options?.body instanceof FormData
  const token = getToken()
  const isBlob = options?.responseType === 'blob'
  const headers: HeadersInit = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options?.headers ?? {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  }
  const res = await fetch(`${BASE_URL}${path}`, {
    headers,
    ...options,
  })

  if (res.status === 401 && !path.startsWith('/auth/login')) {
    clearSession()
  }

  if (!res.ok) {
    let message = `Request failed with status ${res.status}`
    try {
      const body = await res.json()
      if (body?.message) message = body.message
    } catch {
      // ignore parse errors
    }
    throw new Error(message)
  }

  if (res.status === 204) return undefined as T
  if (isBlob) return (await res.blob()) as T
  return (await res.json()) as T
}

export const api = {
  auth: {
    login: (body: LoginRequest) =>
      request<LoginResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    me: () => request<UserDto>('/auth/me'),
    changePassword: (body: ChangePasswordRequest) =>
      request<{ message: string }>('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
  },

  users: {
    list: () => request<UserDto[]>('/users'),
    detail: (id: number) => request<UserDto>(`/users/${id}`),
    create: (body: CreateUserRequest) =>
      request<UserDto>('/users', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    update: (id: number, body: UpdateUserRequest) =>
      request<UserDto>(`/users/${id}`, {
        method: 'PUT',
        body: JSON.stringify(body),
      }),
    resetPassword: (id: number, body: ResetPasswordRequest) =>
      request<{ message: string }>(`/users/${id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    remove: (id: number) =>
      request<{ message: string }>(`/users/${id}`, {
        method: 'DELETE',
      }),
  },

  dashboard: {
    stats: () => request<DashboardStatsDto>('/dashboard/stats'),
    userStats: (signal?: AbortSignal) =>
      request<UserDashboardStatsDto>('/dashboard/user-stats', { signal }),
    userActivity: (limit = 8, signal?: AbortSignal) =>
      request<UserRecentActivityDto[]>(`/dashboard/user-activity?limit=${limit}`, { signal }),
    managerStats: () => request<ManagerDashboardStatsDto>('/dashboard/manager-stats'),
    adminStats: () => request<AdminDashboardStatsDto>('/dashboard/admin-stats'),
    workflowCounts: () => request<WorkflowCountsDto>('/dashboard/workflow-counts'),
  },

  admin: {
    health: () => request<SystemHealthDto>('/admin/system/health'),
    exportBackup: () => request<Blob>('/admin/backup/export', { method: 'POST', responseType: 'blob' }),
    backupHistory: () => request<BackupHistoryResponseDto>('/admin/backup/history'),
  },

  requisitions: {
    list: (params?: {
      search?: string
      clientId?: number
      sectorCode?: string
      status?: string
      workflowStatus?: string
      from?: string
      to?: string
      dueFrom?: string
      dueTo?: string
      createdFrom?: string
      createdTo?: string
      clientResponseStatus?: string
      actionRequired?: boolean
      page?: number
      pageSize?: number
      sortBy?: string
      sortDirection?: 'asc' | 'desc'
    }, signal?: AbortSignal): Promise<PagedResultDto<RequisitionDto>> => {
      const qs = new URLSearchParams()
      if (params?.search) qs.set('search', params.search)
      if (params?.clientId) qs.set('clientId', String(params.clientId))
      if (params?.sectorCode) qs.set('sectorCode', params.sectorCode)
      if (params?.status) qs.set('status', params.status)
      if (params?.workflowStatus) qs.set('workflowStatus', params.workflowStatus)
      if (params?.from) qs.set('from', params.from)
      if (params?.to) qs.set('to', params.to)
      if (params?.dueFrom) qs.set('dueFrom', params.dueFrom)
      if (params?.dueTo) qs.set('dueTo', params.dueTo)
      if (params?.createdFrom) qs.set('createdFrom', params.createdFrom)
      if (params?.createdTo) qs.set('createdTo', params.createdTo)
      if (params?.clientResponseStatus) qs.set('clientResponseStatus', params.clientResponseStatus)
      if (params?.actionRequired) qs.set('actionRequired', 'true')
      if (params?.page) qs.set('page', String(params.page))
      if (params?.pageSize) qs.set('pageSize', String(params.pageSize))
      if (params?.sortBy) qs.set('sortBy', params.sortBy)
      if (params?.sortDirection) qs.set('sortDirection', params.sortDirection)
      const query = qs.toString()
      return request<PagedResultDto<RequisitionDto>>(`/requisitions${query ? `?${query}` : ''}`, { signal })
    },
    stats: (params?: {
      search?: string
      clientId?: number
      sectorCode?: string
      status?: string
      workflowStatus?: string
    }) => {
      const qs = new URLSearchParams()
      if (params?.search) qs.set('search', params.search)
      if (params?.clientId) qs.set('clientId', String(params.clientId))
      if (params?.sectorCode) qs.set('sectorCode', params.sectorCode)
      if (params?.status) qs.set('status', params.status)
      if (params?.workflowStatus) qs.set('workflowStatus', params.workflowStatus)
      const query = qs.toString()
      return request<RequisitionStatsDto>(`/requisitions/stats${query ? `?${query}` : ''}`)
    },
    detail: (id: number) => request<RequisitionDto>(`/requisitions/${id}`),
    create: (body: CreateRequisitionRequest) =>
      request<RequisitionDto>('/requisitions', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    submitForReview: (id: number, notes: string) =>
      request<RequisitionDto>(`/requisitions/${id}/submit-review`, {
        method: 'POST',
        body: JSON.stringify({ notes }),
      }),
    setOfferType: (id: number, offerType: OfferType) =>
      request<RequisitionDto>(`/requisitions/${id}/offer-type`, {
        method: 'PUT',
        body: JSON.stringify({ offerType }),
      }),
    offerWorkspace: (id: number) =>
      request<OfferWorkspaceDto>(`/requisitions/${id}/offer-workspace`),
    saveOfferDraft: (id: number, partType: OfferPartType, notes: string | null) =>
      request<OfferWorkspaceDto>(`/requisitions/${id}/offer-drafts/${partType}`, {
        method: 'PUT',
        body: JSON.stringify({ notes }),
      }),
    deleteOfferDraft: (id: number, partType: OfferPartType) =>
      request<void>(`/requisitions/${id}/offer-drafts/${partType}`, {
        method: 'DELETE',
      }),
    submitRevisedWork: (id: number, notes?: string) =>
      request<RequisitionDto>(`/requisitions/${id}/submit-revised-work`, {
        method: 'POST',
        body: JSON.stringify({ notes }),
      }),
    submitToClient: (id: number, body: SubmitToClientRequest) =>
      request<RequisitionDto>(`/requisitions/${id}/submit-to-client`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    recordClientResponse: (id: number, body: RecordClientResponseRequest) =>
      request<RequisitionDto>(`/requisitions/${id}/record-client-response`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    complete: (id: number, notes?: string) =>
      request<RequisitionDto>(`/requisitions/${id}/complete`, {
        method: 'POST',
        body: JSON.stringify({ notes }),
      }),
    startSupply: (id: number, notes?: string) =>
      request<RequisitionDto>(`/requisitions/${id}/start-supply`, {
        method: 'POST',
        body: JSON.stringify({ notes }),
      }),
    confirmSupply: (id: number, notes?: string) =>
      request<RequisitionDto>(`/requisitions/${id}/confirm-supply`, {
        method: 'POST',
        body: JSON.stringify({ notes }),
      }),
    cancel: (id: number, notes: string) =>
      request<RequisitionDto>(`/requisitions/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ notes }),
      }),
    update: (id: number, body: UpdateRequisitionRequest) =>
      request<RequisitionDto>(`/requisitions/${id}`, {
        method: 'PUT',
        body: JSON.stringify(body),
      }),
    remove: (id: number) =>
      request<void>(`/requisitions/${id}`, {
        method: 'DELETE',
      }),
    attachments: {
      list: (id: number) => request<AttachmentDto[]>(`/requisitions/${id}/attachments`),
      upload: (
        id: number,
        file: File,
        clientResponseRoundId?: number,
        partType?: OfferPartType,
      ) => {
        const form = new FormData()
        form.append('file', file)
        if (clientResponseRoundId != null) form.append('clientResponseRoundId', String(clientResponseRoundId))
        if (partType != null) form.append('partType', partType)
        return request<AttachmentDto>(`/requisitions/${id}/attachments`, {
          method: 'POST',
          body: form,
        })
      },
      remove: (attachmentId: number) =>
        request<void>(`/attachments/${attachmentId}`, {
          method: 'DELETE',
        }),
    },
    workflow: {
      review: (id: number, action: 'approve' | 'changes-required' | 'reject', notes: string) =>
        request<RequisitionDto>(`/requisitions/${id}/review`, {
          method: 'POST',
          body: JSON.stringify({ action, notes }),
        }),
    },
  },
  attachments: {
    createPreviewToken: async (id: number) => {
      const { token } = await request<{ token: string }>(`/attachments/${id}/preview-token`, {
        method: 'POST',
      })
      return `${BASE_URL}/attachments/${id}/preview?token=${encodeURIComponent(token)}`
    },
    download: async (id: number, fileName: string) => {
      const blob = await request<Blob>(`/attachments/${id}/download`, {
        responseType: 'blob',
      })
      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = fileName
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000)
    },
  },

  clients: {
    list: () => request<ClientDto[]>('/clients'),
    create: (body: CreateClientRequest) =>
      request<ClientDto>('/clients', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    update: (id: number, body: UpdateClientRequest) =>
      request<void>(`/clients/${id}`, {
        method: 'PUT',
        body: JSON.stringify(body),
      }),
    remove: (id: number) =>
      request<void>(`/clients/${id}`, {
        method: 'DELETE',
      }),
  },

  sectors: {
    list: () => request<SectorDto[]>('/sectors'),
  },

  notifications: {
    list: () => request<NotificationsListDto>('/notifications'),
    markRead: (id: number) =>
      request<void>(`/notifications/${id}/read`, {
        method: 'POST',
      }),
    markAllRead: () =>
      request<void>('/notifications/read-all', {
        method: 'POST',
      }),
  },

  permissions: {
    matrix: () => request<PermissionMatrixDto>('/permissions/matrix'),
    updateRole: (role: string, body: UpdatePermissionsRequest) =>
      request<void>(`/permissions/role/${role}`, {
        method: 'PUT',
        body: JSON.stringify(body),
      }),
    updateUser: (userId: number, body: UpdatePermissionsRequest) =>
      request<void>(`/permissions/user/${userId}`, {
        method: 'PUT',
        body: JSON.stringify(body),
      }),
    myPermissions: (signal?: AbortSignal) =>
      request<string[]>('/permissions/my-permissions', { signal }),
  },

}