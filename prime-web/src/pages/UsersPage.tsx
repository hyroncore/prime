import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

import { useToast } from '@/hooks/use-toast'
import { formatRelativeTime } from '@/lib/format'
import type { UserDto } from '@/lib/types'
import { useAuthStore } from '@/store/useAuthStore'

type SortKey = 'username' | 'displayName' | 'role' | 'isActive' | 'lastLoginAt'
type SortDir = 'asc' | 'desc' | null

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: 'displayName', label: 'المستخدم' },
  { key: 'role', label: 'الدور' },
  { key: 'isActive', label: 'الحالة' },
  { key: 'lastLoginAt', label: 'آخر دخول' },
]

const PAGE_SIZE = 10

function roleLabel(role: UserDto['role']) {
  if (role === 'Admin') return 'مسؤول النظام'
  if (role === 'Manager') return 'مدير'
  return 'مستخدم قياسي'
}

export function UsersPage() {
  const navigate = useNavigate()
  const users = useAuthStore((s) => s.users)
  const fetchUsers = useAuthStore((s) => s.fetchUsers)
  const resetUserPassword = useAuthStore((s) => s.resetUserPassword)
  const deleteUser = useAuthStore((s) => s.deleteUser)
  const currentUser = useAuthStore((s) => s.user)

  const { toast } = useToast()

  const successToast = (title: string) =>
    toast({
      title,
      className:
        'border-green-200 bg-green-50 text-green-800 dark:border-green-900 dark:bg-green-950/60 dark:text-green-300',
    })

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [sortKey, setSortKey] = useState<SortKey | null>(null)
  const [sortDir, setSortDir] = useState<SortDir>(null)
  const [page, setPage] = useState(1)

  const [resetTarget, setResetTarget] = useState<UserDto | null>(null)
  const [resetPassword, setResetPassword] = useState('')
  const [resetBusy, setResetBusy] = useState(false)
  const [resetError, setResetError] = useState<string | null>(null)

  const [deleteTarget, setDeleteTarget] = useState<UserDto | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    fetchUsers()
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : 'تعذر تحميل المستخدمين.')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [fetchUsers])

  const openUserForm = (user?: UserDto) => {
    navigate(user ? `/users/${user.id}/edit` : '/users/new')
  }

  const handleResetPassword = async () => {
    if (!resetTarget) return
    if (resetPassword.length < 8) {
      setResetError('كلمة المرور الجديدة يجب ألا تقل عن 8 أحرف')
      return
    }
    setResetBusy(true)
    setResetError(null)
    try {
      await resetUserPassword(resetTarget.id, resetPassword)
      setResetTarget(null)
      setResetPassword('')
      successToast('تمت إعادة تعيين كلمة المرور بنجاح')
    } catch (e) {
      setResetError(e instanceof Error ? e.message : 'حدث خطأ أثناء إعادة التعيين')
    } finally {
      setResetBusy(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleteBusy(true)
    setDeleteError(null)
    try {
      await deleteUser(deleteTarget.id)
      setDeleteTarget(null)
      successToast('تم حذف المستخدم بنجاح')
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : 'حدث خطأ أثناء الحذف')
    } finally {
      setDeleteBusy(false)
    }
  }

  const filteredUsers = useMemo(() => {
    const term = searchTerm.trim().toLocaleLowerCase('ar')
    if (!term) return users
    return users.filter((user) =>
      [user.username, user.displayName, roleLabel(user.role)]
        .some((value) => value.toLocaleLowerCase('ar').includes(term)),
    )
  }, [searchTerm, users])

  const sorted = useMemo(() => {
    const list = [...filteredUsers]
    if (sortKey && sortDir) {
      list.sort((a, b) => {
        const av = String(a[sortKey] ?? '')
        const bv = String(b[sortKey] ?? '')
        const cmp = av.localeCompare(bv, 'ar')
        return sortDir === 'asc' ? cmp : -cmp
      })
    }
    return list
  }, [filteredUsers, sortKey, sortDir])

  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE))
  const pageRows = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  useEffect(() => {
    if (page > totalPages) setPage(totalPages)
  }, [page, totalPages])

  const handleSort = (key: SortKey) => {
    if (sortKey !== key) {
      setSortKey(key)
      setSortDir('asc')
    } else if (sortDir === 'asc') {
      setSortDir('desc')
    } else {
      setSortKey(null)
      setSortDir(null)
    }
  }

  if (loading) {
    return (
      <main dir="rtl" className="mx-auto w-full max-w-screen-2xl space-y-8">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border/70 pb-6">
          <div>
            <Skeleton className="mb-2 h-8 w-48 rounded-lg" />
            <Skeleton className="h-4 w-64 rounded-lg" />
          </div>
          <Skeleton className="h-11 w-32 rounded-lg" />
        </header>
        <section
          aria-label="ملخص المستخدمين"
          className="grid grid-cols-1 gap-4 sm:grid-cols-3"
        >
          {Array.from({ length: 3 }).map((_, i) => (
            <Card key={i} className="space-y-3 p-5 shadow-none">
              <Skeleton className="h-3 w-24 rounded" />
              <Skeleton className="h-8 w-16 rounded" />
            </Card>
          ))}
        </section>
        <section aria-label="قائمة المستخدمين">
          <Card className="overflow-hidden shadow-none">
            <CardContent className="space-y-3 p-5">
              <Skeleton className="h-4 w-36 rounded" />
              <Skeleton className="h-11 w-full rounded-lg" />
            </CardContent>
            <div className="space-y-3 border-t border-border/70 p-5">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-11 w-full rounded-lg" />
              ))}
            </div>
          </Card>
        </section>
      </main>
    )
  }

  return (
    <main dir="rtl" className="mx-auto w-full max-w-screen-2xl space-y-8">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border/70 pb-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">المستخدمون</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            إدارة حسابات الدخول والأدوار وصلاحيات النظام
          </p>
        </div>
        <Button
          type="button"
          onClick={() => navigate('/users/new')}
          className="min-h-11 w-full sm:w-auto"
        >
          إضافة مستخدم
        </Button>
      </header>

      {loadError && (
        <Card className="border-destructive/30 bg-destructive/5 shadow-none">
          <CardContent className="p-4">
            <p role="alert" className="text-sm text-destructive">{loadError}</p>
          </CardContent>
        </Card>
      )}

      <section
        aria-label="ملخص المستخدمين"
        className="grid grid-cols-1 gap-4 sm:grid-cols-3"
      >
        {[
          { title: 'إجمالي المستخدمين', value: users.length },
          { title: 'الحسابات النشطة', value: users.filter((user) => user.isActive).length },
          { title: 'الحسابات المعطلة', value: users.filter((user) => !user.isActive).length },
        ].map((stat) => (
          <Card key={stat.title} className="p-5 shadow-none">
            <p className="text-sm font-medium text-muted-foreground">{stat.title}</p>
            <p className="mt-3 text-3xl font-semibold tracking-tight tabular-nums">
              {stat.value}
            </p>
          </Card>
        ))}
      </section>

      <section aria-labelledby="users-list-heading" className="space-y-3">
        <header className="flex flex-wrap items-end justify-between gap-2">
          <div className="space-y-1">
            <h2 id="users-list-heading" className="text-base font-semibold">
              قائمة المستخدمين
            </h2>
            <p className="text-sm text-muted-foreground">
              ابحث عن حساب أو رتّب القائمة حسب العمود.
            </p>
          </div>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {searchTerm.trim() ? 'نتائج البحث' : 'إجمالي المستخدمين'}: {sorted.length}
          </p>
        </header>

        <Card className="overflow-hidden shadow-none">
          <CardContent className="grid gap-3 border-b border-border/70 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end sm:px-5">
            <div className="space-y-2">
              <Label htmlFor="users-search" className="text-sm font-medium">
                البحث في المستخدمين
              </Label>
              <Input
                id="users-search"
                value={searchTerm}
                onChange={(event) => {
                  setSearchTerm(event.target.value)
                  setPage(1)
                }}
                placeholder="ابحث بالاسم أو اسم المستخدم أو الدور..."
                className="min-h-11 w-full text-sm"
              />
            </div>
            <p className="text-xs text-muted-foreground sm:pb-3">
              تعرض الصفحة حتى {PAGE_SIZE} مستخدمين
            </p>
          </CardContent>

          {users.length === 0 ? (
            <CardContent className="flex min-h-56 flex-col items-center justify-center gap-2 p-6 text-center">
              <h3 className="text-base font-semibold text-foreground">
                لا يوجد مستخدمون بعد
              </h3>
              <p className="max-w-sm text-sm text-muted-foreground">
                أضف أول مستخدم للسماح بالدخول إلى النظام
              </p>
            </CardContent>
          ) : (
            <>
              <div
                role="region"
                aria-label="جدول المستخدمين"
                tabIndex={0}
                className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
            <Table className="min-w-[760px]">
              <caption className="sr-only">
                قائمة المستخدمين — {sorted.length} مستخدم، صفحة {page} من {totalPages}
              </caption>
              <TableHeader>
                <TableRow className="border-b border-border hover:bg-transparent">
                  {COLUMNS.map((col) => (
                    <TableHead
                      key={col.key}
                      scope="col"
                      aria-sort={
                        sortKey === col.key && sortDir
                          ? sortDir === 'asc' ? 'ascending' : 'descending'
                          : 'none'
                      }
                      className="px-5"
                    >
                      <button
                        type="button"
                        onClick={() => handleSort(col.key)}
                        className="inline-flex min-h-11 items-center gap-2 text-start text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {col.label}
                        {sortKey === col.key && sortDir && (
                          <span className="text-[10px] font-medium">
                            {sortDir === 'asc' ? 'تصاعدي' : 'تنازلي'}
                          </span>
                        )}
                      </button>
                    </TableHead>
                  ))}
                  <TableHead scope="col" className="px-5 text-center">
                    الإجراءات
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageRows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="px-5 py-12 text-center text-sm text-muted-foreground">
                      لا توجد نتائج مطابقة لبحثك
                    </TableCell>
                  </TableRow>
                ) : (
                  pageRows.map((user) => (
                    <TableRow key={user.id}>
                      <TableCell className="px-5 py-3.5">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">
                            {user.displayName || user.username}
                            {user.id === currentUser?.id && (
                              <span className="ms-2 text-xs font-medium text-muted-foreground">
                                (أنت)
                              </span>
                            )}
                          </p>
                          <span dir="ltr" className="mt-1 block truncate text-start font-mono text-xs text-muted-foreground">
                            @{user.username}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="px-5 py-3.5 text-sm">
                        {roleLabel(user.role)}
                      </TableCell>
                      <TableCell className="px-5 py-3.5">
                        <Badge
                          variant={user.isActive ? 'success' : 'secondary'}
                          className="rounded-full"
                        >
                          {user.isActive ? 'نشط' : 'معطل'}
                        </Badge>
                      </TableCell>
                      <TableCell className="px-5 py-3.5 text-sm text-muted-foreground">
                        {user.lastLoginAt ? formatRelativeTime(user.lastLoginAt) : '—'}
                      </TableCell>
                      <TableCell className="px-5 py-3.5 text-center">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              aria-label={`إجراءات المستخدم ${user.username}`}
                              className="min-h-10 rounded-md px-3 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary motion-reduce:transition-none"
                            >
                              إجراءات
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="start" className="w-44">
                            <DropdownMenuItem onClick={() => openUserForm(user)}>
                              تعديل
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => {
                                setResetTarget(user)
                                setResetPassword('')
                                setResetError(null)
                              }}
                            >
                              إعادة تعيين كلمة المرور
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            {user.id !== currentUser?.id && (
                              <DropdownMenuItem
                                onClick={() => {
                                  setDeleteTarget(user)
                                  setDeleteError(null)
                                }}
                                className="text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 focus:text-red-700 dark:focus:text-red-400 focus:bg-red-50 dark:focus:bg-red-950/40"
                              >
                                حذف
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
              </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 px-4 py-3 sm:px-5">
              <span className="text-xs text-muted-foreground">
                عرض {sorted.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, sorted.length)} من إجمالي {sorted.length}
              </span>
              <nav aria-label="التنقل بين صفحات المستخدمين" className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="min-h-11 px-3 text-sm"
                >
                  السابق
                </Button>
                <span className="text-xs text-muted-foreground" aria-live="polite">
                  صفحة {page} من {totalPages}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="min-h-11 px-3 text-sm"
                >
                  التالي
                </Button>
              </nav>
            </div>
            </>
          )}
        </Card>
      </section>

      <Dialog
        open={resetTarget != null}
        onOpenChange={(open) => !open && !resetBusy && setResetTarget(null)}
      >
        <DialogContent className="max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">
              إعادة تعيين كلمة المرور
            </DialogTitle>
            <DialogDescription className="text-sm">
              تعيين كلمة مرور جديدة للمستخدم{' '}
              <span dir="ltr" className="font-semibold text-foreground">
                {resetTarget?.username}
              </span>
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(event) => {
              event.preventDefault()
              void handleResetPassword()
            }}
            className="space-y-5"
          >
            <div className="space-y-1.5">
              <Label htmlFor="reset-user-password">كلمة المرور الجديدة</Label>
              <Input
                id="reset-user-password"
                dir="ltr"
                type="password"
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                placeholder="8 أحرف على الأقل"
                aria-invalid={Boolean(resetError)}
                aria-describedby={resetError ? 'reset-user-password-error' : undefined}
                className="min-h-11 text-sm"
              />
            </div>

            {resetError && (
              <p
                id="reset-user-password-error"
                role="alert"
                className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
              >
                {resetError}
              </p>
            )}

            <div className="flex flex-col gap-3 min-[480px]:flex-row">
              <Button
                type="submit"
                disabled={resetBusy}
                aria-busy={resetBusy}
                className="min-h-11 w-full min-[480px]:w-auto"
              >
                {resetBusy ? 'جارٍ الحفظ...' : 'إعادة التعيين'}
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setResetTarget(null)}
                disabled={resetBusy}
                className="min-h-11 w-full min-[480px]:w-auto"
              >
                إلغاء
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={deleteTarget != null}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
      >
        <AlertDialogContent className="max-w-md" dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-semibold">
              تأكيد الحذف
            </AlertDialogTitle>
            <AlertDialogDescription className="text-sm">
              هل أنت متأكد من حذف المستخدم{' '}
              <span dir="ltr" className="font-semibold text-foreground">
                {deleteTarget?.username}
              </span>
              ؟ لا يمكن التراجع عن هذا الإجراء.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError && (
            <p
              role="alert"
              className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
            >
              {deleteError}
            </p>
          )}
          <AlertDialogFooter className="flex-col gap-2 sm:flex-row sm:justify-end">
            <Button
              variant="destructive"
              onClick={() => void handleDelete()}
              disabled={deleteBusy}
              aria-busy={deleteBusy}
              className="min-h-11 w-full sm:w-auto"
            >
              {deleteBusy ? 'جارٍ الحذف...' : 'حذف المستخدم'}
            </Button>
            <Button
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              disabled={deleteBusy}
              className="min-h-11 w-full sm:w-auto"
            >
              إلغاء
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  )
}