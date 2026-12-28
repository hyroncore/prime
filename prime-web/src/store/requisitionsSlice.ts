import type { StateCreator } from 'zustand'
import { api } from '@/lib/api'
import { SECTORS } from '@/lib/format'
import type {
  AdminDashboardStatsDto,
  ManagerDashboardStatsDto,
  RequisitionDto,
  RequisitionStatsDto,
  SectorDto,
  UserDashboardStatsDto,
} from '@/lib/types'
import type { AppStore } from './types'

export interface RequisitionFilters {
  search: string
  clientId: number | null
  sectorCode: string | null
  status: string | null
  workflowStatus: string | null
  dueFrom: string | null
  dueTo: string | null
  createdFrom: string | null
  createdTo: string | null
  clientResponseStatus: string | null
  actionRequired: boolean
}

export type RequisitionSortKey =
  | 'identifier'
  | 'clientName'
  | 'requestStatus'
  | 'workflowStatus'
  | 'assignedEmployee'
  | 'title'
  | 'createdAt'

const initialFilters: RequisitionFilters = {
  search: '',
  clientId: null,
  sectorCode: null,
  status: null,
  workflowStatus: null,
  dueFrom: null,
  dueTo: null,
  createdFrom: null,
  createdTo: null,
  clientResponseStatus: null,
  actionRequired: false,
}

export interface RequisitionsData {
  loading: boolean
  error: string | null
  kpiStats: RequisitionStatsDto | null
  userStats: UserDashboardStatsDto | null
  managerStats: ManagerDashboardStatsDto | null
  adminStats: AdminDashboardStatsDto | null
  requisitions: RequisitionDto[]
  requisitionTotal: number
  requisitionPage: number
  requisitionSort: { key: RequisitionSortKey; direction: 'asc' | 'desc' } | null
  activeRequisition: RequisitionDto | null
  filters: RequisitionFilters
  sectors: SectorDto[]
}

export function createInitialRequisitionsData(): RequisitionsData {
  return {
    loading: false,
    error: null,
    kpiStats: null,
    userStats: null,
    managerStats: null,
    adminStats: null,
    requisitions: [],
    requisitionTotal: 0,
    requisitionPage: 1,
    requisitionSort: null,
    activeRequisition: null,
    filters: { ...initialFilters },
    sectors: SECTORS,
  }
}

export interface RequisitionsSlice extends RequisitionsData {
  setRequisitionSort: (sort: { key: RequisitionSortKey; direction: 'asc' | 'desc' } | null) => void
  fetchRequisitions: (page?: number) => Promise<void>
  openDrawer: (id: number) => Promise<void>
  setFilter: (patch: Partial<RequisitionFilters>) => void
  resetFilters: () => void
  setUserStats: (stats: UserDashboardStatsDto) => void
  setManagerStats: (stats: ManagerDashboardStatsDto) => void
  setAdminStats: (stats: AdminDashboardStatsDto) => void
  createRequisition: (body: Parameters<typeof api.requisitions.create>[0]) => Promise<RequisitionDto>
  updateRequisition: (id: number, body: Parameters<typeof api.requisitions.update>[1]) => Promise<void>
  deleteRequisition: (id: number) => Promise<void>
}

let searchTimer: ReturnType<typeof setTimeout> | undefined
let listSeq = 0
let requisitionRequest: { key: string; promise: Promise<void> } | null = null

export function resetRequisitionsRuntime(): void {
  clearTimeout(searchTimer)
  searchTimer = undefined
  listSeq += 1
  requisitionRequest = null
}

export const createRequisitionsSlice: StateCreator<AppStore, [], [], RequisitionsSlice> = (
  set,
  get,
) => ({
  ...createInitialRequisitionsData(),

  setRequisitionSort: (requisitionSort) => set({ requisitionSort, requisitionPage: 1 }),

  fetchRequisitions: async (requestedPage) => {
    const { filters, requisitionPage, requisitionSort } = get()
    const page = requestedPage ?? requisitionPage
    const requestKey = JSON.stringify({ filters, page, requisitionSort })
    if (requisitionRequest?.key === requestKey) return requisitionRequest.promise

    const seq = ++listSeq
    const promise = (async () => {
      set({ loading: true })
      try {
        const [requisitions, kpiStats] = await Promise.all([
          api.requisitions.list({
            search: filters.search || undefined,
            clientId: filters.clientId ?? undefined,
            sectorCode: filters.sectorCode ?? undefined,
            status: filters.status ?? undefined,
            workflowStatus: filters.workflowStatus ?? undefined,
            dueFrom: filters.dueFrom ?? undefined,
            dueTo: filters.dueTo ?? undefined,
            createdFrom: filters.createdFrom ?? undefined,
            createdTo: filters.createdTo ?? undefined,
            clientResponseStatus: filters.clientResponseStatus ?? undefined,
            actionRequired: filters.actionRequired || undefined,
            page,
            pageSize: 10,
            sortBy: requisitionSort?.key,
            sortDirection: requisitionSort?.direction,
          }),
          api.requisitions.stats({
            search: filters.search || undefined,
            clientId: filters.clientId ?? undefined,
            sectorCode: filters.sectorCode ?? undefined,
            status: filters.status ?? undefined,
            workflowStatus: filters.workflowStatus ?? undefined,
          }),
        ])
        if (seq !== listSeq) return
        set({
          requisitions: requisitions.items,
          requisitionTotal: requisitions.totalCount,
          requisitionPage: requisitions.page,
          kpiStats,
          error: null,
        })
      } catch (error) {
        if (seq !== listSeq) return
        set({ error: error instanceof Error ? error.message : 'حدث خطأ في تحميل الطلبات' })
      } finally {
        if (seq === listSeq) set({ loading: false })
      }
    })()
    requisitionRequest = { key: requestKey, promise }
    try {
      await promise
    } finally {
      if (requisitionRequest?.promise === promise) requisitionRequest = null
    }
  },

  openDrawer: async (id) => {
    try {
      const detail = await api.requisitions.detail(id)
      set({ activeRequisition: detail, drawerOpen: true })
    } catch {
      const fallback = get().requisitions.find((r) => r.id === id)
      if (fallback) set({ activeRequisition: fallback, drawerOpen: true })
    }
  },

  setFilter: (patch) => {
    set({ filters: { ...get().filters, ...patch }, requisitionPage: 1 })
    if (Object.prototype.hasOwnProperty.call(patch, 'search')) {
      clearTimeout(searchTimer)
      searchTimer = setTimeout(() => void get().fetchRequisitions(), 300)
    } else {
      void get().fetchRequisitions()
    }
  },

  resetFilters: () => {
    set({ filters: { ...initialFilters }, requisitionPage: 1 })
    void get().fetchRequisitions()
  },

  setUserStats: (stats) => set({ userStats: stats }),
  setManagerStats: (stats) => set({ managerStats: stats }),
  setAdminStats: (stats) => set({ adminStats: stats }),

  createRequisition: async (body) => {
    const requisition = await api.requisitions.create(body)
    await get().fetchRequisitions(1)
    return requisition
  },

  updateRequisition: async (id, body) => {
    const updated = await api.requisitions.update(id, body)
    await get().fetchRequisitions()
    if (get().activeRequisition?.id === id) {
      set({ activeRequisition: updated })
    }
  },

  deleteRequisition: async (id) => {
    await api.requisitions.remove(id)
    if (get().activeRequisition?.id === id) {
      set({ activeRequisition: null, drawerOpen: false })
    }
    await get().fetchRequisitions()
  },
})
