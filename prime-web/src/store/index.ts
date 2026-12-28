import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { createAuthSlice } from './authSlice'
import { createClientsSlice } from './clientsSlice'
import { migrateLegacyStorage, APP_STORAGE_KEY, PERSIST_VERSION } from './persistence'
import { createRequisitionsSlice } from './requisitionsSlice'
import { createSettingsSlice, isThemePreference } from './settingsSlice'
import { createUiSlice } from './uiSlice'
import type { AppStore } from './types'

migrateLegacyStorage()

export const useAppStore = create<AppStore>()(
  persist(
    (...args) => ({
      ...createAuthSlice(...args),
      ...createSettingsSlice(...args),
      ...createRequisitionsSlice(...args),
      ...createClientsSlice(...args),
      ...createUiSlice(...args),
    }),
    {
      name: APP_STORAGE_KEY,
      version: PERSIST_VERSION,
      partialize: (state) => ({
        token: state.token,
        user: state.user,
        theme: state.theme,
      }),
      merge: (persisted, current) => {
        const stored = persisted as Partial<Pick<AppStore, 'token' | 'user' | 'theme'>> | undefined
        return {
          ...current,
          token: stored?.token ?? current.token,
          user: stored?.user ?? current.user,
          theme: isThemePreference(stored?.theme) ? stored.theme : current.theme,
        }
      },
    },
  ),
)

export { applyTheme } from './settingsSlice'
export type { ThemePreference } from './settingsSlice'
export { readStoredTheme } from './persistence'
