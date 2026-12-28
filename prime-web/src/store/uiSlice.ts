import type { StateCreator } from 'zustand'
import { api } from '@/lib/api'
import type { AppStore } from './types'

export interface UiData {
  drawerOpen: boolean
  notificationUnread: number
}

export function createInitialUiData(): UiData {
  return {
    drawerOpen: false,
    notificationUnread: 0,
  }
}

export interface UiSlice extends UiData {
  closeDrawer: () => void
  fetchNotifications: () => Promise<void>
}

let notificationsSeq = 0

export function resetUiRuntime(): void {
  notificationsSeq += 1
}

export const createUiSlice: StateCreator<AppStore, [], [], UiSlice> = (set) => ({
  ...createInitialUiData(),

  closeDrawer: () => set({ drawerOpen: false, activeRequisition: null }),

  fetchNotifications: async () => {
    const seq = notificationsSeq
    try {
      const data = await api.notifications.list()
      if (seq === notificationsSeq) set({ notificationUnread: data.unreadCount })
    } catch {
      // silent — polling should not disrupt the app
    }
  },
})
