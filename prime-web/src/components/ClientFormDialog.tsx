import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ClientForm } from '@/components/clients/ClientForm'
import type { ClientDto } from '@/lib/types'

interface ClientFormDialogProps {
  open: boolean
  client: ClientDto | null
  onClose: () => void
}

export function ClientFormDialog({ open, client, onClose }: ClientFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent dir="rtl" className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-base font-bold">
            {client ? 'تعديل العميل' : 'إضافة عميل جديد'}
          </DialogTitle>
          <DialogDescription className="text-xs">
            أدخل بيانات العميل والجهة التابع لها.
          </DialogDescription>
        </DialogHeader>
        <ClientForm
          key={client?.id ?? 'new'}
          client={client ?? undefined}
          onSaved={onClose}
          onCancel={onClose}
        />
        <Button variant="outline" onClick={onClose} className="w-full text-xs font-semibold">
          إغلاق
        </Button>
      </DialogContent>
    </Dialog>
  )
}
