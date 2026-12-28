import type { StateCreator } from 'zustand'
import { api } from '@/lib/api'
import type { ClientDto } from '@/lib/types'
import type { AppStore } from './types'

export interface ClientsData {
  clients: ClientDto[]
  clientsLoading: boolean
}

export function createInitialClientsData(): ClientsData {
  return {
    clients: [],
    clientsLoading: false,
  }
}

export interface ClientsSlice extends ClientsData {
  fetchClients: () => Promise<void>
  createClient: (body: Parameters<typeof api.clients.create>[0]) => Promise<ClientDto>
  updateClient: (id: number, body: Parameters<typeof api.clients.update>[1]) => Promise<void>
  deleteClient: (id: number) => Promise<void>
}

let clientRequest: Promise<void> | null = null
let clientSeq = 0

export function resetClientsRuntime(): void {
  clientSeq += 1
  clientRequest = null
}

export const createClientsSlice: StateCreator<AppStore, [], [], ClientsSlice> = (set, get) => ({
  ...createInitialClientsData(),

  fetchClients: async () => {
    if (clientRequest) return clientRequest
    const seq = clientSeq
    const request = (async () => {
      set({ clientsLoading: true })
      try {
        const clients = await api.clients.list()
        if (seq === clientSeq) set({ clients })
      } finally {
        if (seq === clientSeq) set({ clientsLoading: false })
      }
    })()
    clientRequest = request
    try {
      await request
    } finally {
      if (clientRequest === request) clientRequest = null
    }
  },

  createClient: async (body) => {
    const client = await api.clients.create(body)
    await get().fetchClients()
    return client
  },

  updateClient: async (id, body) => {
    await api.clients.update(id, body)
    await get().fetchClients()
  },

  deleteClient: async (id) => {
    await api.clients.remove(id)
    await get().fetchClients()
  },
})
