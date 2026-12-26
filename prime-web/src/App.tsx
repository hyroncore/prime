import { Navigate, Route, Routes } from 'react-router-dom'
import { useEffect, useState, lazy, Suspense } from 'react'
import { ClientFormDialog } from '@/components/ClientFormDialog'
import { Header } from '@/components/layout/Header'
import { PlantFormDialog } from '@/components/PlantFormDialog'
import { RequisitionDrawer } from '@/components/RequisitionDrawer'
import { Sidebar } from '@/components/Sidebar'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { Toaster } from '@/components/ui/toaster'
import { TooltipProvider } from '@/components/ui/tooltip'
import { LoginPage } from '@/pages/LoginPage'
import { useAppStore } from '@/store/useAppStore'
import { useAuthStore } from '@/store/useAuthStore'
import { applyTheme, useSettingsStore } from '@/store/useSettingsStore'

const DashboardRedirect = lazy(() => import('@/components/DashboardRedirect').then(m => ({ default: m.DashboardRedirect })))
const UserDashboardPage = lazy(() => import('@/pages/UserDashboardPage').then(m => ({ default: m.UserDashboardPage })))
const ManagerDashboardPage = lazy(() => import('@/pages/ManagerDashboardPage').then(m => ({ default: m.ManagerDashboardPage })))
const AdminDashboardPage = lazy(() => import('@/pages/AdminDashboardPage').then(m => ({ default: m.AdminDashboardPage })))
const RequisitionsPage = lazy(() => import('@/pages/RequisitionsPage').then(m => ({ default: m.RequisitionsPage })))
const NewRequisitionPage = lazy(() => import('@/pages/NewRequisitionPage').then(m => ({ default: m.NewRequisitionPage })))
const RequisitionDetailPage = lazy(() => import('@/pages/RequisitionDetailPage').then(m => ({ default: m.RequisitionDetailPage })))
const RequisitionEditPage = lazy(() => import('@/pages/RequisitionEditPage').then(m => ({ default: m.RequisitionEditPage })))
const RequisitionPrintPage = lazy(() => import('@/pages/RequisitionPrintPage').then(m => ({ default: m.RequisitionPrintPage })))
const NotificationsPage = lazy(() => import('@/pages/NotificationsPage').then(m => ({ default: m.NotificationsPage })))
const ClientsPage = lazy(() => import('@/pages/ClientsPage').then(m => ({ default: m.ClientsPage })))
const NewClientPage = lazy(() => import('@/pages/clients/NewClientPage').then(m => ({ default: m.NewClientPage })))
const UsersPage = lazy(() => import('@/pages/UsersPage').then(m => ({ default: m.UsersPage })))
const UserFormPage = lazy(() => import('@/pages/UserFormPage').then(m => ({ default: m.UserFormPage })))
const NewUserPage = lazy(() => import('@/pages/users/NewUserPage').then(m => ({ default: m.NewUserPage })))
const AccountPage = lazy(() => import('@/pages/AccountPage').then(m => ({ default: m.AccountPage })))
const WorkflowPage = lazy(() => import('@/pages/WorkflowPage').then(m => ({ default: m.WorkflowPage })))

function PageSkeleton() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/40">
      <p className="text-sm font-bold text-muted-foreground">جاري التحميل...</p>
    </div>
  )
}

function ThemeEngine() {
  const theme = useSettingsStore((s) => s.theme)

  useEffect(() => {
    applyTheme(theme)
    if (theme !== 'system') return

    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => applyTheme('system')
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [theme])

  return null
}

function AuthGate({ children }: { children: React.ReactNode }) {
  const token = useAuthStore((s) => s.token)
  const fetchMe = useAuthStore((s) => s.fetchMe)
  const logout = useAuthStore((s) => s.logout)
  const [checking, setChecking] = useState(Boolean(token))

  useEffect(() => {
    if (!token) {
      setChecking(false)
      return
    }
    let cancelled = false
    setChecking(true)
    fetchMe()
      .catch(() => {
        if (!cancelled) logout()
      })
      .finally(() => {
        if (!cancelled) setChecking(false)
      })
    return () => {
      cancelled = true
    }
  }, [token, fetchMe, logout])

  if (!token) return <LoginPage />
  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/40">
        <p className="text-sm font-bold text-muted-foreground">جارٍ التحقق من الجلسة...</p>
      </div>
    )
  }
  return <>{children}</>
}

function RequireAdmin({ children }: { children: React.ReactNode }) {
  const role = useAuthStore((s) => s.user?.role)
  if (role !== 'Admin') return <Navigate to="/dashboard" replace />
  return <>{children}</>
}

function RequireManager({ children }: { children: React.ReactNode }) {
  const role = useAuthStore((s) => s.user?.role)
  if (role !== 'Manager' && role !== 'Admin') return <Navigate to="/dashboard" replace />
  return <>{children}</>
}

function NotificationsPoller() {
  const fetchNotifications = useAppStore((s) => s.fetchNotifications)

  useEffect(() => {
    void fetchNotifications()
    const interval = setInterval(() => void fetchNotifications(), 60_000)
    const onFocus = () => void fetchNotifications()
    window.addEventListener('focus', onFocus)
    return () => {
      clearInterval(interval)
      window.removeEventListener('focus', onFocus)
    }
  }, [fetchNotifications])

  return null
}

export default function App() {
  return (
    <div dir="rtl" className="min-h-screen bg-background text-foreground print:bg-white print:text-black">
      <ThemeEngine />
      <AuthGate>
        <TooltipProvider>
          <SidebarProvider>
            <Sidebar />
            <SidebarInset className="min-w-0 print:bg-white">
              <Header />
              <div className="flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-10 lg:py-10 print:px-0 print:py-0">
                <Routes>
                <Route path="/" element={<Navigate to="/dashboard" replace />} />
                <Route path="/dashboard" element={<Suspense fallback={<PageSkeleton />}> <DashboardRedirect /> </Suspense>} />
                <Route path="/dashboard/user" element={<Suspense fallback={<PageSkeleton />}> <UserDashboardPage /> </Suspense>} />
                <Route path="/dashboard/manager" element={<Suspense fallback={<PageSkeleton />}> <ManagerDashboardPage /> </Suspense>} />
                <Route path="/dashboard/admin" element={<Suspense fallback={<PageSkeleton />}> <AdminDashboardPage /> </Suspense>} />
                <Route path="/requisitions" element={<Suspense fallback={<PageSkeleton />}> <RequisitionsPage /> </Suspense>} />
                <Route path="/requisitions/new" element={<Suspense fallback={<PageSkeleton />}> <NewRequisitionPage /> </Suspense>} />
                <Route path="/requisitions/:id" element={<Suspense fallback={<PageSkeleton />}> <RequisitionDetailPage /> </Suspense>} />
                <Route path="/requisitions/:id/edit" element={<Suspense fallback={<PageSkeleton />}> <RequisitionEditPage /> </Suspense>} />
                <Route path="/requisitions/:id/print" element={<Suspense fallback={<PageSkeleton />}> <RequisitionPrintPage /> </Suspense>} />
                <Route path="/notifications" element={<Suspense fallback={<PageSkeleton />}> <NotificationsPage /> </Suspense>} />
                <Route path="/clients" element={<Suspense fallback={<PageSkeleton />}> <ClientsPage /> </Suspense>} />
                <Route
                  path="/clients/new"
                  element={
                    <RequireManager>
                      <Suspense fallback={<PageSkeleton />}> <NewClientPage /> </Suspense>
                    </RequireManager>
                  }
                />
                <Route
                  path="/users"
                  element={
                    <RequireAdmin>
                      <Suspense fallback={<PageSkeleton />}> <UsersPage /> </Suspense>
                    </RequireAdmin>
                  }
                />
                <Route
                  path="/users/new"
                  element={
                    <RequireAdmin>
                      <Suspense fallback={<PageSkeleton />}> <NewUserPage /> </Suspense>
                    </RequireAdmin>
                  }
                />
                <Route
                  path="/users/:id/edit"
                  element={
                    <RequireAdmin>
                      <Suspense fallback={<PageSkeleton />}> <UserFormPage /> </Suspense>
                    </RequireAdmin>
                  }
                />
                <Route path="/account" element={<Suspense fallback={<PageSkeleton />}> <AccountPage /> </Suspense>} />
                <Route
                  path="/workflow"
                  element={
                    <RequireManager>
                      <Suspense fallback={<PageSkeleton />}> <WorkflowPage /> </Suspense>
                    </RequireManager>
                  }
                />
                <Route path="*" element={<Navigate to="/dashboard" replace />} />
                </Routes>
              </div>
            </SidebarInset>

            <ClientFormDialog />
            <PlantFormDialog />
            <RequisitionDrawer />
            <NotificationsPoller />
            <Toaster />
          </SidebarProvider>
        </TooltipProvider>
      </AuthGate>
    </div>
  )
}