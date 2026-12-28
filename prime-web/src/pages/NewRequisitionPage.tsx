import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { CalendarBlankIcon } from '@phosphor-icons/react'
import { ar } from 'date-fns/locale'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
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
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import { useFileDropzone } from '@/hooks/useFileDropzone'
import { api } from '@/lib/api'
import { formatBytes, getDefaultDraftVersionId, toDateKey, validateAttachment } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/store'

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
  return (
    <span className="text-destructive" aria-hidden="true">
      {' '}*
    </span>
  )
}

const dateFieldClassName =
  'relative inline-flex h-9 w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-input bg-background not-dark:bg-clip-padding px-[calc(--spacing(3)-1px)] text-start text-base leading-8.5 text-foreground shadow-xs/5 outline-none transition-shadow before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] not-focus-visible:not-aria-invalid:before:shadow-[0_1px_--theme(--color-black/4%)] focus-visible:border-ring focus-visible:aria-invalid:border-destructive/64 aria-invalid:border-destructive/36 disabled:pointer-events-none disabled:opacity-64 sm:h-8 sm:text-sm sm:leading-7.5 dark:bg-input/32 dark:not-focus-visible:not-aria-invalid:before:shadow-[0_-1px_--theme(--color-white/6%)]'

export function NewRequisitionPage() {
  const navigate = useNavigate()
  const clients = useAppStore((s) => s.clients)
  const sectors = useAppStore((s) => s.sectors)
  const fetchClients = useAppStore((s) => s.fetchClients)
  const createRequisition = useAppStore((s) => s.createRequisition)
  const openDrawer = useAppStore((s) => s.openDrawer)
  const activeClients = clients.filter((client) => client.isActive)

  const [submitting, setSubmitting] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)
  const [optionsError, setOptionsError] = useState<string | null>(null)
  const [pendingFiles, setPendingFiles] = useState<File[]>([])
  const [fileErrors, setFileErrors] = useState<string[]>([])
  const fileInputRef = useRef<HTMLInputElement>(null)
  const { toast } = useToast()

  useEffect(() => {
    if (clients.length === 0) {
      void fetchClients().catch((error: unknown) =>
        setOptionsError(error instanceof Error ? error.message : 'تعذر تحميل قائمة العملاء.'),
      )
    }
  }, [fetchClients, clients.length])

  const handleFiles = (files: File[]) => {
    const errors: string[] = []
    const accepted: File[] = []
    for (const file of files) {
      const error = validateAttachment(file)
      if (error) errors.push(error)
      else accepted.push(file)
    }
    if (accepted.length > 0) setPendingFiles((prev) => [...prev, ...accepted])
    setFileErrors(errors)
  }

  const dropzone = useFileDropzone(handleFiles)

  const removeFile = (index: number) => {
    setPendingFiles((prev) => prev.filter((_, i) => i !== index))
  }

  const form = useForm<FormValues>({
    mode: 'onSubmit',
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
    shouldFocusError: true,
  })

  const onSubmit = async (values: FormValues) => {
    setSubmitting(true)
    setServerError(null)
    try {
      const created = await createRequisition({
        clientId: Number(values.clientId),
        sectorCode: values.sectorCode,
        externalRef: values.externalRef.trim(),
        title: values.title.trim(),
        dueDate: values.dueDate ? toDateKey(values.dueDate) : toDateKey(new Date()),
        receivedAt: toDateKey(values.receivedAt),
        clientNotes: values.clientNotes.trim() || null,
      })
      if (pendingFiles.length > 0) {
        const draftVersionId = getDefaultDraftVersionId(created)
        if (draftVersionId == null) {
          toast({
            title: 'تعذر رفع المرفقات',
            description: 'لم يتم العثور على نسخة مسودة مرتبطة بالطلب.',
            variant: 'destructive',
          })
        } else {
          let failures = 0
          let firstUploadError: string | null = null
          for (const file of pendingFiles) {
            try {
              await api.requisitions.attachments.upload(created.id, file, draftVersionId)
            } catch (error) {
              failures += 1
              firstUploadError ??=
                error instanceof Error ? error.message : 'تعذر رفع أحد المرفقات'
            }
          }
          if (failures > 0) {
            toast({
              title: `تعذر رفع ${failures} من المرفقات (${pendingFiles.length})`,
              description: firstUploadError ?? undefined,
              variant: 'destructive',
            })
          }
        }
      }
      navigate('/requisitions', { state: { createdIdentifier: created.identifier } })
      void openDrawer(created.id)
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'حدث خطأ أثناء إنشاء الطلب')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div dir="rtl" className="mx-auto w-full max-w-4xl space-y-6">
      <header className="space-y-3">
        <Button
          type="button"
          variant="ghost"
          onClick={() => navigate('/requisitions')}
          className="min-h-11 px-2"
        >
          العودة إلى الطلبات
        </Button>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">طلب شراء جديد</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            سيُولّد المعرف تلقائياً بصيغة S-[القسم]-[تسلسل] مثل: S-10-00001
          </p>
        </div>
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
          onSubmit={form.handleSubmit(onSubmit)}
          noValidate
          aria-busy={submitting}
          className="space-y-6"
        >
          <section aria-labelledby="requisition-participants-heading">
            <Card>
              <CardHeader>
                <CardTitle id="requisition-participants-heading" className="text-base font-bold">
                  الجهة والقسم
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 items-start gap-6 border-t pt-5 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="clientId"
                  rules={{ required: 'يرجى اختيار العميل' }}
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        العميل<RequiredMark />
                      </FormLabel>
                      {activeClients.length === 0 ? (
                        <div className="space-y-2">
                          <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
                            لا يوجد عملاء نشطون — أضف عميلاً من صفحة العملاء أولاً.
                          </p>
                          <Button
                            type="button"
                            variant="link"
                            onClick={() => navigate('/clients')}
                            className="min-h-11 px-0"
                          >
                            الانتقال إلى صفحة العملاء
                          </Button>
                        </div>
                      ) : (
                        <Select
                          value={field.value}
                          onValueChange={field.onChange}
                          itemToStringLabel={(value) => {
                            const client = activeClients.find((item) => String(item.id) === String(value))
                            return client
                              ? `${client.name} — ${client.companyName}`
                              : String(value ?? '')
                          }}
                        >
                          <FormControl>
                            <SelectTrigger ref={field.ref} onBlur={field.onBlur}>
                              <SelectValue placeholder="اختر العميل" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectPopup>
                            {activeClients.map((client) => (
                              <SelectItem key={client.id} value={String(client.id)}>
                                {client.name} — {client.companyName}
                              </SelectItem>
                            ))}
                          </SelectPopup>
                        </Select>
                      )}
                      <FormDescription>
                        لا يظهر في القائمة إلا العملاء النشطون
                      </FormDescription>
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
                      <FormLabel>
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
                      <FormDescription>القسم المختص بالطلب (يدخل في تكوين المعرف)</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </CardContent>
            </Card>
          </section>

          <section aria-labelledby="requisition-details-heading">
            <Card>
              <CardHeader>
                <CardTitle id="requisition-details-heading" className="text-base font-bold">
                  تفاصيل الطلب
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-6 border-t pt-5">
                <div className="grid grid-cols-1 items-start gap-6 sm:grid-cols-2">
                  <FormField
                    control={form.control}
                    name="externalRef"
                    rules={{
                      required: 'يرجى إدخال المرجع الخارجي',
                      validate: (value) =>
                        Boolean(value.trim()) || 'يرجى إدخال المرجع الخارجي',
                    }}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          المرجع الخارجي<RequiredMark />
                        </FormLabel>
                        <FormControl>
                          <Input
                            {...field}
                            placeholder="مثال: SL75-2026"
                            dir="ltr"
                            className="text-start"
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
                        <FormLabel>تاريخ استلام الطلب</FormLabel>
                        <Popover>
                          <PopoverTrigger asChild>
                            <FormControl>
                              <button
                                type="button"
                                aria-label="اختيار تاريخ استلام الطلب"
                                ref={field.ref}
                                onBlur={field.onBlur}
                                className={cn(
                                  dateFieldClassName,
                                  !field.value && 'text-muted-foreground/72'
                                )}
                              >
                                <span dir="ltr" className="text-start tabular-nums">
                                  {toDateKey(field.value)}
                                </span>
                                <CalendarBlankIcon
                                  className="size-4 shrink-0 opacity-80"
                                  aria-hidden="true"
                                />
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
                        <FormDescription>
                          تاريخ وصول الطلب من العميل (يمكن أن يكون سابقاً)
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <div className="grid grid-cols-1 items-start gap-6 sm:grid-cols-2">
                  <FormField
                    control={form.control}
                    name="dueDate"
                    rules={{ required: 'يرجى تحديد تاريخ الاستحقاق' }}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          تاريخ الاستحقاق<RequiredMark />
                        </FormLabel>
                        <Popover>
                          <PopoverTrigger asChild>
                            <FormControl>
                              <button
                                type="button"
                                aria-label="اختيار تاريخ الاستحقاق"
                                ref={field.ref}
                                onBlur={field.onBlur}
                                className={cn(
                                  dateFieldClassName,
                                  !field.value && 'text-muted-foreground/72'
                                )}
                              >
                                {field.value ? (
                                  <span dir="ltr" className="text-start tabular-nums">
                                    {toDateKey(field.value)}
                                  </span>
                                ) : (
                                  <span>اختر التاريخ</span>
                                )}
                                <CalendarBlankIcon
                                  className="size-4 shrink-0 opacity-80"
                                  aria-hidden="true"
                                />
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
                    rules={{
                      required: 'يرجى إدخال عنوان الطلب',
                      validate: (value) =>
                        Boolean(value.trim()) || 'يرجى إدخال عنوان الطلب',
                    }}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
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
                      <FormLabel>ملاحظات العميل</FormLabel>
                      <FormControl>
                        <Textarea
                          {...field}
                          placeholder="أي تفاصيل إضافية وردت من العميل (اختياري)"
                          rows={4}
                        />
                      </FormControl>
                      <FormDescription>اختياري — تظهر في تفاصيل الطلب وسجل التدقيق</FormDescription>
                    </FormItem>
                  )}
                />
              </CardContent>
            </Card>
          </section>

          <section aria-labelledby="requisition-attachments-heading">
            <Card>
              <CardHeader>
                <CardTitle id="requisition-attachments-heading" className="text-base font-bold">
                  المرفقات
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 border-t pt-5">
                <div
                  {...dropzone.handlers}
                  className={`rounded-lg border-2 border-dashed p-5 text-center transition-colors ${
                    dropzone.isDragOver
                      ? 'border-primary bg-primary/5'
                      : 'border-border bg-muted/30'
                  }`}
                >
                  <Input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    hidden
                    className="hidden"
                    aria-label="اختيار مرفقات الطلب"
                    onChange={(event) => {
                      const files = Array.from(event.target.files ?? [])
                      event.target.value = ''
                      handleFiles(files)
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={submitting}
                    className="min-h-11"
                  >
                    إضافة ملفات
                  </Button>
                  <p className="mt-2 text-sm text-muted-foreground">
                    اسحب الملفات وأفلتها هنا أو اختر من جهازك
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    PDF وWord وExcel وDWG وZIP وغيرها — الحد الأقصى 10 م.ب للملف الواحد
                  </p>
                </div>

                {pendingFiles.length > 0 && (
                  <ul aria-label="الملفات المختارة" className="divide-y divide-border">
                    {pendingFiles.map((file, index) => (
                      <li
                        key={`${file.name}-${file.size}-${index}`}
                        className="flex items-center justify-between gap-3 py-2.5"
                      >
                        <div className="min-w-0">
                          <p dir="ltr" className="truncate text-sm font-medium text-start">
                            {file.name}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {formatBytes(file.size)}
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => removeFile(index)}
                          disabled={submitting}
                          className="min-h-11 shrink-0 text-destructive hover:text-destructive"
                        >
                          إزالة
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}

                {fileErrors.length > 0 && (
                  <ul role="alert" className="space-y-2">
                    {fileErrors.map((error, index) => (
                      <li
                        key={index}
                        className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
                      >
                        {error}
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </section>

          {serverError && (
            <p
              role="alert"
              className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-3 text-sm text-destructive"
            >
              {serverError}
            </p>
          )}

          <div className="flex flex-col gap-3 border-t pt-5 sm:flex-row sm:items-center">
            <Button
              type="submit"
              disabled={submitting}
              className="min-h-11 w-full sm:w-auto sm:min-w-40"
            >
              {submitting ? 'جارٍ حفظ الطلب...' : 'حفظ الطلب'}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => navigate('/requisitions')}
              disabled={submitting}
              className="min-h-11 w-full sm:w-auto"
            >
              إلغاء
            </Button>
          </div>
        </form>
      </Form>
    </div>
  )
}