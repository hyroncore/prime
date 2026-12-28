import { isThemePreference, type ThemePreference } from './settingsSlice'

export const APP_STORAGE_KEY = 'prime.store'
export const AUTH_TOKEN_KEY = 'prime.auth.token'
export const PERSIST_VERSION = 1

const LEGACY_AUTH_STORAGE_KEY = 'prime.auth'
const LEGACY_SETTINGS_STORAGE_KEY = 'prime-settings'

type StoredEnvelope = {
  state?: unknown
  version?: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readEnvelope(key: string): StoredEnvelope | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    return isRecord(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function migrateLegacyStorage(): void {
  if (typeof window === 'undefined') return
  try {
    const legacyAuth = readEnvelope(LEGACY_AUTH_STORAGE_KEY)
    const legacySettings = readEnvelope(LEGACY_SETTINGS_STORAGE_KEY)
    if (!legacyAuth && !legacySettings) return

    const current = readEnvelope(APP_STORAGE_KEY)
    const currentState = isRecord(current?.state) ? current.state : {}
    const authState = isRecord(legacyAuth?.state) ? legacyAuth.state : {}
    const settingsState = isRecord(legacySettings?.state) ? legacySettings.state : {}

    const token = current
      ? typeof currentState.token === 'string'
        ? currentState.token
        : null
      : typeof authState.token === 'string'
        ? authState.token
        : null
    const user = current
      ? isRecord(currentState.user)
        ? currentState.user
        : null
      : isRecord(authState.user)
        ? authState.user
        : null
    const theme = isThemePreference(currentState.theme)
      ? currentState.theme
      : isThemePreference(settingsState.theme)
        ? settingsState.theme
        : 'system'

    localStorage.setItem(
      APP_STORAGE_KEY,
      JSON.stringify({
        state: { token, user, theme },
        version: PERSIST_VERSION,
      }),
    )
    if (token && !localStorage.getItem(AUTH_TOKEN_KEY)) {
      localStorage.setItem(AUTH_TOKEN_KEY, token)
    }
    localStorage.removeItem(LEGACY_AUTH_STORAGE_KEY)
    localStorage.removeItem(LEGACY_SETTINGS_STORAGE_KEY)
  } catch {
    // ignore storage errors — the app falls back to defaults
  }
}

export function readStoredTheme(): ThemePreference {
  if (typeof window === 'undefined') return 'system'
  const current = readEnvelope(APP_STORAGE_KEY)
  const currentState = isRecord(current?.state) ? current.state : {}
  if (isThemePreference(currentState.theme)) return currentState.theme

  const legacy = readEnvelope(LEGACY_SETTINGS_STORAGE_KEY)
  const legacyState = isRecord(legacy?.state) ? legacy.state : {}
  return isThemePreference(legacyState.theme) ? legacyState.theme : 'system'
}

export function clearPersistedAuth(): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem(AUTH_TOKEN_KEY)
    localStorage.removeItem(LEGACY_AUTH_STORAGE_KEY)
    const current = readEnvelope(APP_STORAGE_KEY)
    if (!current) return
    const state = isRecord(current.state)
      ? { ...current.state, token: null, user: null }
      : { token: null, user: null }
    localStorage.setItem(
      APP_STORAGE_KEY,
      JSON.stringify({
        state,
        version: typeof current.version === 'number' ? current.version : PERSIST_VERSION,
      }),
    )
  } catch {
    // ignore storage errors
  }
}
