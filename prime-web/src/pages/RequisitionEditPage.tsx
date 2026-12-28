import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { ar } from 'date-fns/locale'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Textarea } from '@/components/ui/textarea'
import { Skeleton } from '@/components/ui/skeleton'
import { useToast } from '@/hooks/use-toast'
import { useArrowFieldNavigation } from '@/hooks/useArrowFieldNavigation'
import { api } from '@/lib/api'
import { toDateKey } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'

interface FormValues {
  clientId: string
  sectorCode: string
  externalRef: string
  title: string
  dueDate: Date | undefined
  receivedAt: Date
  clientNotes: string
}

function RequiredMark() {
  return <span className="text-red-600"> *</span>
}

export function RequisitionEditPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const requisitionId = Number(id)

  const clients = useAppStore((s) => s.clients)
  const sectors = useAppStore((s) => s.sectors)
  const fetchClients = useAppStore((s) => s.fetchClients)
  const updateRequisition = useAppStore((s) => s.updateRequisition)
  const [currentClientId, setCurrentClientId] = useState<number | null>(null)
  const availableClients = clients.filter(
    (client) => client.isActive || client.id === currentClientId,
  )

  const { toast } = useToast()

  const successToast = (title: string) =>
    toast({
      title,
      className:
        'border-green-200 bg-green-50 text-green-800 dark:border-green-900 dark:bg-green-950/60 dark:text-green-300',
    })

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [optionsError, setOptionsError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)
  const formRef = useRef<HTMLFormElement>(null)
  useArrowFieldNavigation(formRef)

  const form = useForm<FormValues>({
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: {
      clientId: '',
      sectorCode: '',
      externalRef: '',
      title: '',
      dueDate: undefined,
      receivedAt: new Date(),
      clientNotes: '',
    },
  })

  useEffect(() => {
    if (clients.length === 0) {
      void fetchClients().catch((error: unknown) =>
        setOptionsError(error instanceof Error ? error.message : 'تعذر تحميل قائمة العملاء.'),
      )
    }
  }, [fetchClients, clients.length])

  useEffect(() => {
    if (!Number.isFinite(requisitionId)) {
      setLoadError('طلب غير صالح')
      setLoading(false)
      return
    }
    setLoading(true)
    setLoadError(null)
    api.requisitions
      .detail(requisitionId)
      .then((requisition) => {
        setCurrentClientId(requisition.clientId)
        form.reset({
          clientId: String(requisition.clientId),
          sectorCode: requisition.sectorCode,
          externalRef: requisition.externalRef,
          title: requisition.title,
          dueDate: new Date(requisition.dueDate),
          receivedAt: new Date(requisition.receivedAt),
          clientNotes: requisition.clientNotes ?? '',
        })
      })
      .catch((e) => setLoadError(e instanceof Error ? e.message : 'تعذر تحميل بيانات الطلب'))
      .finally(() => setLoading(false))
  }, [requisitionId, form])

  const onSubmit = async (values: FormValues) => {
    setSubmitting(true)
    setServerError(null)
    try {
      await updateRequisition(requisitionId, {
        externalRef: values.externalRef.trim(),
        clientId: Number(values.clientId),
        sectorCode: values.sectorCode,
        title: values.title.trim(),
        dueDate: values.dueDate ? toDateKey(values.dueDate) : toDateKey(new Date()),
        receivedAt: toDateKey(values.receivedAt),
        clientNotes: values.clientNotes.trim() || null,
      })
      successToast('تم تعديل الطلب بنجاح')
      navigate(`/requisitions/${requisitionId}`)
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'حدث خطأ أثناء تعديل الطلب')
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-4 w-40 rounded-lg" />
        <div className="flex items-center justify-between">
          <div>
            <Skeleton className="mb-2 h-8 w-48 rounded-lg" />
            <Skeleton className="h-4 w-64 rounded-lg" />
          </div>
          <Skeleton className="h-9 w-28 rounded-lg" />
        </div>
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-10 rounded-lg" />
          ))}
        </div>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="space-y-5">
        <button
          onClick={() => navigate('/requisitions')}
          className="rounded-sm text-xs font-bold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          رجوع إلى قائمة الطلبات ←
        </button>
        <div className="py-16 text-center">
          <p className="text-sm font-bold">{loadError}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            قد يكون الطلب محذوفاً أو أن الرابط غير صحيح
          </p>
          <Button
            onClick={() => navigate('/requisitions')}
            className="mt-5 bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold"
          >
            العودة لقائمة الطلبات
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div dir="rtl" className="mx-auto w-full max-w-3xl space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">تعديل الطلب</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">عدّل بيانات الطلب — المعرف يبقى كما هو</p>
        </div>
        <Button
          type="button"
          variant="ghost"
          onClick={() => navigate(`/requisitions/${requisitionId}`)}
          className="min-h-11 px-2 text-xs font-bold text-muted-foreground"
        >
          رجوع
        </Button>
      </header>

      {optionsError && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4">
          <p className="text-sm text-destructive">{optionsError}</p>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setOptionsError(null)
              void fetchClients().catch((error: unknown) =>
                setOptionsError(error instanceof Error ? error.message : 'تعذر تحميل قائمة العملاء.'),
              )
            }}
          >
            إعادة المحاولة
          </Button>
        </div>
      )}

      <Form {...form}>
        <form
          ref={formRef}
          onSubmit={form.handleSubmit(onSubmit)}
          noValidate
          aria-busy={submitting}
          className="space-y-8"
        >
          <section className="space-y-4">
            <p className="text-[11px] font-bold text-muted-foreground tracking-wide">
              العميل والقسم
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="clientId"
                rules={{ required: 'يرجى اختيار العميل' }}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs font-bold">
                      العميل<RequiredMark />
                    </FormLabel>
                    <Select
                      value={field.value}
                      onValueChange={field.onChange}
                      itemToStringLabel={(value) => {
                        const client = availableClients.find((item) => String(item.id) === String(value))
                        if (!client) return String(value ?? '')
                        return client.isActive
                          ? `${client.name} — ${client.companyName}`
                          : `${client.name} — ${client.companyName} (غير نشط)`
                      }}
                    >
                      <FormControl>
                        <SelectTrigger ref={field.ref} onBlur={field.onBlur}>
                          <SelectValue placeholder="اختر العميل" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectPopup>
                        {availableClients.map((client) => (
                          <SelectItem key={client.id} value={String(client.id)}>
                            {client.name} — {client.companyName}
                            {!client.isActive && ' (غير نشط)'}
                          </SelectItem>
                        ))}
                      </SelectPopup>
                    </Select>
                    <FormDescription>العميل صاحب الطلب</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="sectorCode"
                rules={{ required: 'يرجى اختيار القسم' }}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs font-bold">
                      القسم<RequiredMark />
                    </FormLabel>
                    <Select
                      value={field.value}
                      onValueChange={field.onChange}
                      itemToStringLabel={(value) => {
                        const sector = sectors.find((item) => item.code === String(value))
                        return sector
                          ? `${sector.code} - ${sector.nameArabic}`
                          : String(value ?? '')
                      }}
                    >
                      <FormControl>
                        <SelectTrigger ref={field.ref} onBlur={field.onBlur}>
                          <SelectValue placeholder="اختر القسم" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectPopup>
                        {sectors.map((sector) => (
                          <SelectItem key={sector.code} value={sector.code}>
                            {sector.code} - {sector.nameArabic}
                          </SelectItem>
                        ))}
                      </SelectPopup>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          </section>

          <Separator />

          <section className="space-y-4">
            <p className="text-[11px] font-bold text-muted-foreground tracking-wide">
              تفاصيل الطلب
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="externalRef"
                rules={{ required: 'يرجى إدخال المرجع الخارجي' }}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs font-bold">
                      المرجع الخارجي<RequiredMark />
                    </FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        placeholder="مثال: SL75-2026"
                        dir="ltr"
                        className="text-left"
                      />
                    </FormControl>
                    <FormDescription>الرقم المرجعي الصادر من جهة العميل</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="receivedAt"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs font-bold">تاريخ استلام الطلب</FormLabel>
                    <Popover>
                      <PopoverTrigger asChild>
                        <FormControl>
                          <button
                            type="button"
                            className={cn(
                              'flex h-11 w-full items-center justify-between gap-2 rounded-lg border border-input bg-transparent px-3 text-sm transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                              field.value ? 'font-bold' : 'font-normal text-muted-foreground'
                            )}
                          >
                            <span dir="ltr" className="text-start tabular-nums">
                              {toDateKey(field.value)}
                            </span>
                            <span className="text-[10px] font-bold text-muted-foreground">▾</span>
                          </button>
                        </FormControl>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start">
                        <Calendar
                          mode="single"
                          selected={field.value}
                          onSelect={field.onChange}
                          locale={ar}
                        />
                      </PopoverContent>
                    </Popover>
                    <FormDescription>تاريخ وصول الطلب من العميل (يمكن أن يكون سابقاً)</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="dueDate"
                rules={{ required: 'يرجى تحديد تاريخ الاستحقاق' }}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs font-bold">
                      تاريخ الاستحقاق<RequiredMark />
                    </FormLabel>
                    <Popover>
                      <PopoverTrigger asChild>
                        <FormControl>
                          <button
                            type="button"
                            className={cn(
                              'flex h-11 w-full items-center justify-between gap-2 rounded-lg border border-input bg-transparent px-3 text-sm transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                              field.value ? 'font-bold' : 'font-normal text-muted-foreground'
                            )}
                          >
                            {field.value ? (
                              <span dir="ltr" className="text-start tabular-nums">
                                {toDateKey(field.value)}
                              </span>
                            ) : (
                              <span>اختر التاريخ</span>
                            )}
                            <span className="text-[10px] font-bold text-muted-foreground">▾</span>
                          </button>
                        </FormControl>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start">
                        <Calendar
                          mode="single"
                          selected={field.value}
                          onSelect={field.onChange}
                          locale={ar}
                        />
                      </PopoverContent>
                    </Popover>
                    <FormDescription>آخر موعد لتقديم العرض</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="title"
                rules={{ required: 'يرجى إدخال عنوان الطلب' }}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs font-bold">
                      عنوان الطلب<RequiredMark />
                    </FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        placeholder="وصف مختصر للطلب، مثال: توريد قطع غيار مضخات الأسمنت"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="clientNotes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-bold">ملاحظات العميل</FormLabel>
                  <FormControl>
                    <Textarea
                      {...field}
                      placeholder="أي تفاصيل إضافية وردت من العميل (اختياري)"
                      rows={3}
                    />
                  </FormControl>
                  <FormDescription>اختياري — تظهر في تفاصيل الطلب وسجل التدقيق</FormDescription>
                </FormItem>
              )}
            />
          </section>

          {serverError && (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm font-semibold text-destructive">
              {serverError}
            </p>
          )}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Button
              type="submit"
              disabled={submitting}
              aria-busy={submitting}
              className="min-h-11 w-full text-xs font-bold sm:w-auto sm:px-10"
            >
              {submitting ? 'جارٍ الحفظ...' : 'حفظ التعديلات'}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => navigate(`/requisitions/${requisitionId}`)}
              disabled={submitting}
              className="min-h-11 w-full text-xs font-bold sm:w-auto"
            >
              إلغاء
            </Button>
          </div>
        </form>
      </Form>
    </div>
  )
}