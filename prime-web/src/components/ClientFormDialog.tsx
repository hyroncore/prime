import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ClientForm } from '@/components/clients/ClientForm'
import { useAppStore } from '@/store/useAppStore'

export function ClientFormDialog() {
  const open = useAppStore((s) => s.clientDialogOpen)
  const close = useAppStore((s) => s.closeClientDialog)
  const editingClient = useAppStore((s) => s.editingClient)

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent dir="rtl" className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-base font-bold">
            {editingClient ? 'تعديل العميل' : 'إضافة عميل جديد'}
          </DialogTitle>
          <DialogDescription className="text-xs">
            أدخل بيانات العميل والجهة التابع لها.
          </DialogDescription>
        </DialogHeader>
        <ClientForm
          key={editingClient?.id ?? 'new'}
          client={editingClient ?? undefined}
          onSaved={close}
          onCancel={close}
        />
        <Button variant="outline" onClick={close} className="w-full text-xs font-semibold">
          إغلاق
        </Button>
      </DialogContent>
    </Dialog>
  )
}
