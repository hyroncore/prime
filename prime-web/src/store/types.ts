import type { AuthSlice } from './authSlice'
import type { ClientsSlice } from './clientsSlice'
import type { RequisitionsSlice } from './requisitionsSlice'
import type { SettingsSlice } from './settingsSlice'
import type { UiSlice } from './uiSlice'

export type AppStore = AuthSlice & SettingsSlice & RequisitionsSlice & ClientsSlice & UiSlice
