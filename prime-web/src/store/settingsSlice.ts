import type { StateCreator } from 'zustand'
import type { AppStore } from './types'

export type ThemePreference = 'system' | 'light' | 'dark'

export interface SettingsSlice {
  theme: ThemePreference
  setTheme: (theme: ThemePreference) => void
}

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark'
}

export const createSettingsSlice: StateCreator<AppStore, [], [], SettingsSlice> = (set) => ({
  theme: 'system',
  setTheme: (theme) => set({ theme }),
})

function systemPrefersDark(): boolean {
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

function themeIsDark(theme: ThemePreference): boolean {
  return theme === 'dark' || (theme === 'system' && systemPrefersDark())
}

export function applyTheme(theme: ThemePreference): void {
  document.documentElement.classList.toggle('dark', themeIsDark(theme))
}
