import type { StateCreator } from 'zustand'
import { api } from '@/lib/api'
import type { UpdateUserRequest, UserDto, UserRole } from '@/lib/types'
import type { UserFormValues } from '@/components/users/userSchema'
import { AUTH_TOKEN_KEY } from './persistence'
import { createInitialClientsData, resetClientsRuntime } from './clientsSlice'
import { createInitialRequisitionsData, resetRequisitionsRuntime } from './requisitionsSlice'
import { createInitialUiData, resetUiRuntime } from './uiSlice'
import type { AppStore } from './types'

export interface AuthData {
  token: string | null
  user: UserDto | null
  users: UserDto[]
}

export function createInitialAuthData(): AuthData {
  return {
    token: null,
    user: null,
    users: [],
  }
}

export interface AuthSlice extends AuthData {
  login: (username: string, password: string) => Promise<void>
  logout: () => void
  fetchMe: () => Promise<void>
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>
  fetchUsers: () => Promise<void>
  createUser: (data: UserFormValues) => Promise<UserDto>
  updateUser: (id: number, body: UpdateUserRequest) => Promise<void>
  resetUserPassword: (id: number, newPassword: string) => Promise<void>
  deleteUser: (id: number) => Promise<void>
}

export const createAuthSlice: StateCreator<AppStore, [], [], AuthSlice> = (set, get) => ({
  ...createInitialAuthData(),

  login: async (username, password) => {
    const response = await api.auth.login({ username, password })
    localStorage.setItem(AUTH_TOKEN_KEY, response.token)
    set({ token: response.token, user: response.user })
  },

  logout: () => {
    localStorage.removeItem(AUTH_TOKEN_KEY)
    resetRequisitionsRuntime()
    resetClientsRuntime()
    resetUiRuntime()
    set({
      ...createInitialAuthData(),
      ...createInitialRequisitionsData(),
      ...createInitialClientsData(),
      ...createInitialUiData(),
    })
  },

  fetchMe: async () => {
    const user = await api.auth.me()
    set({ user })
  },

  changePassword: async (currentPassword, newPassword) => {
    await api.auth.changePassword({ currentPassword, newPassword })
  },

  fetchUsers: async () => {
    set({ users: await api.users.list() })
  },

  createUser: async (data) => {
    const roleMap: Record<UserFormValues['role'], UserRole> = {
      standard: 'User',
      admin: 'Manager',
      system_manager: 'Admin',
    }
    return api.users.create({
      username: data.username,
      displayName: data.displayName,
      role: roleMap[data.role],
      initialPassword: data.password,
      isActive: data.active,
      managerId: data.role === 'standard' && data.managerId ? Number(data.managerId) : null,
    })
  },

  updateUser: async (id, body) => {
    const updated = await api.users.update(id, body)
    set({
      users: get().users.map((u) => (u.id === id ? updated : u)),
      ...(get().user?.id === id ? { user: updated } : {}),
    })
  },

  resetUserPassword: async (id, newPassword) => {
    await api.users.resetPassword(id, { newPassword })
  },

  deleteUser: async (id) => {
    await api.users.remove(id)
    set({ users: get().users.filter((u) => u.id !== id) })
  },
})
