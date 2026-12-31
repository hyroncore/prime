import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useToast } from '@/hooks/use-toast'
import { ClientFormDialog } from '@/components/ClientFormDialog'
import { useAppStore } from '@/store'
import type { ClientDto } from '@/lib/types'

export function ClientsPage() {
  const navigate = useNavigate()
  const clients = useAppStore((state) => state.clients)
  const loading = useAppStore((state) => state.clientsLoading)
  const deleteClient = useAppStore((state) => state.deleteClient)
  const fetchClients = useAppStore((state) => state.fetchClients)
  const role = useAppStore((state) => state.user?.role)
  const isAdmin = role === 'Admin'
  const { toast } = useToast()

  const [searchTerm, setSearchTerm] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<ClientDto | null>(null)
  const [editingClient, setEditingClient] = useState<ClientDto | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    if (clients.length === 0) {
      void fetchClients().catch((error: unknown) =>
        setLoadError(error instanceof Error ? error.message : 'تعذر تحميل العملاء.'),
      )
    }
  }, [clients.length, fetchClients])

  const search = searchTerm.trim().toLocaleLowerCase()
  const filteredClients = useMemo(
    () =>
      [...clients]
        .filter((client) => {
          if (!search) return true
          return [
            client.name,
            client.companyName,
            client.primaryContactName ?? '',
            client.primaryContactPhone ?? '',
            client.email ?? '',
          ].some((value) => value.toLocaleLowerCase().includes(search))
        })
        .sort(
          (a, b) =>
            a.name.localeCompare(b.name, 'ar') ||
            a.companyName.localeCompare(b.companyName, 'ar'),
        ),
    [clients, search],
  )

  const activeCount = clients.filter((client) => client.isActive).length
  const metrics = [
    { label: 'إجمالي العملاء', value: clients.length },
    { label: 'العملاء النشطون', value: activeCount },
    ...(isAdmin
      ? []
      : [
          {
            label: 'الطلبات المفتوحة',
            value: clients.reduce(
              (total, client) => total + client.openRequisitions,
              0,
            ),
          },
        ]),
  ]
  const metricsGridClass = isAdmin ? 'sm:grid-cols-2' : 'sm:grid-cols-3'

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await deleteClient(deleteTarget.id)
      setDeleteTarget(null)
      toast({
        title: 'تم حذف العميل بنجاح',
        className:
          'border-green-200 bg-green-50 text-green-800 dark:border-green-900 dark:bg-green-950/60 dark:text-green-300',
      })
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'تعذر حذف العميل.')
    } finally {
      setDeleting(false)
    }
  }

  if (loading && clients.length === 0) {
    return (
      <div dir="rtl" className="space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2">
            <Skeleton className="h-8 w-48 rounded-lg" />
            <Skeleton className="h-4 w-64 rounded-lg" />
          </div>
          <Skeleton className="h-11 w-36 rounded-lg" />
        </header>
        <div className={`grid gap-4 ${metricsGridClass}`}>
          {metrics.map((metric) => (
            <Card key={metric.label} className="space-y-3 p-5">
              <Skeleton className="h-4 w-24 rounded" />
              <Skeleton className="h-8 w-16 rounded" />
            </Card>
          ))}
        </div>
        <Card className="space-y-4 p-5">
          <Skeleton className="h-5 w-32 rounded" />
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-10 w-full rounded" />
          ))}
        </Card>
      </div>
    )
  }

  return (
    <div dir="rtl" className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">العملاء</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            إدارة العملاء والجهات التابعين لها وبيانات الطلبات
          </p>
        </div>
        {isAdmin && (
          <Button onClick={() => navigate('/clients/new')}>إضافة عميل</Button>
        )}
      </header>

      {loadError && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4">
          <p className="text-sm text-destructive">{loadError}</p>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setLoadError(null)
              void fetchClients().catch((error: unknown) =>
                setLoadError(error instanceof Error ? error.message : 'تعذر تحميل العملاء.'),
              )
            }}
          >
            إعادة المحاولة
          </Button>
        </div>
      )}

      <section aria-label="ملخص العملاء" className={`grid gap-4 ${metricsGridClass}`}>
        {metrics.map((metric) => (
          <Card key={metric.label} className="p-5">
            <p className="text-xs font-bold text-muted-foreground">{metric.label}</p>
            <p className="mt-2 text-2xl font-bold tabular-nums tracking-tight">{metric.value}</p>
          </Card>
        ))}
      </section>

      <section aria-label="البحث والتصفية" className="space-y-3">
        <label htmlFor="clients-search" className="text-sm font-bold">
          البحث في العملاء
        </label>
        <Input
          id="clients-search"
          type="search"
          value={searchTerm}
          onChange={(event) => setSearchTerm(event.target.value)}
          placeholder="ابحث باسم العميل أو الجهة أو مسؤول التواصل..."
          className="sm:max-w-md"
        />
      </section>

      <section aria-labelledby="clients-heading" className="space-y-3">
        <header className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="clients-heading" className="text-sm font-bold">
            العملاء
          </h2>
          <span className="text-xs tabular-nums text-muted-foreground">
            {filteredClients.length} عميل
          </span>
        </header>

        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <Table className="min-w-[760px]">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead scope="col">العميل</TableHead>
                  <TableHead scope="col">الجهة</TableHead>
                  <TableHead scope="col">الحالة</TableHead>
                  <TableHead scope="col">مسؤول التواصل</TableHead>
                  <TableHead scope="col">الهاتف</TableHead>
                  <TableHead scope="col">البريد الإلكتروني</TableHead>
                  {isAdmin && (
                    <TableHead scope="col" className="text-center">إجراءات</TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredClients.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={isAdmin ? 7 : 6}
                      className="py-12 text-center"
                    >
                      <p className="font-semibold">
                        {search ? 'لا توجد نتائج مطابقة' : 'لا يوجد عملاء مسجلون'}
                      </p>
                      <p className="mt-1 text-muted-foreground">
                        {search
                          ? 'عدّل عبارة البحث.'
                          : isAdmin
                            ? 'أضف عميلاً لبدء تسجيل الطلبات.'
                            : 'لم تتم إضافة عملاء بعد.'}
                      </p>
                      {!search && isAdmin && (
                        <Button onClick={() => navigate('/clients/new')} className="mt-4">
                          إضافة عميل
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredClients.map((client) => (
                    <TableRow key={client.id}>
                      <TableCell className="font-semibold">{client.name}</TableCell>
                      <TableCell>{client.companyName}</TableCell>
                      <TableCell>
                        <Badge
                          variant={client.isActive ? 'success' : 'secondary'}
                          className="rounded-full"
                        >
                          {client.isActive ? 'نشط' : 'غير نشط'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {client.primaryContactName || '—'}
                      </TableCell>
                      <TableCell className="text-muted-foreground" dir="ltr">
                        {client.primaryContactPhone || '—'}
                      </TableCell>
                      <TableCell className="text-muted-foreground" dir="ltr">
                        {client.email || '—'}
                      </TableCell>
                      {isAdmin && (
                        <TableCell className="text-center">
                          <div className="flex flex-wrap items-center justify-center gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => setEditingClient(client)}
                            >
                              تعديل
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setDeleteTarget(client)
                                setDeleteError(null)
                              }}
                              className="text-destructive hover:text-destructive"
                            >
                              حذف
                            </Button>
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </Card>
      </section>

      <AlertDialog open={deleteTarget != null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent dir="rtl" className="max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-sm font-bold">حذف العميل</AlertDialogTitle>
            <AlertDialogDescription className="text-sm">
              هل تريد حذف العميل «{deleteTarget?.name ?? ''}»؟ لا يمكن حذفه إذا كانت لديه
              طلبات شراء مسجلة.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError && (
            <p role="alert" className="text-sm text-destructive">
              {deleteError}
            </p>
          )}
          <AlertDialogFooter className="flex-col gap-2 sm:flex-col">
            <Button
              variant="destructive"
              disabled={deleting}
              onClick={() => void handleDelete()}
              className="w-full"
            >
              {deleting ? 'جارٍ الحذف...' : 'حذف العميل'}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
              className="w-full"
            >
              إلغاء
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ClientFormDialog
        open={editingClient != null}
        client={editingClient}
        onClose={() => setEditingClient(null)}
      />
    </div>
  )
}
