import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import {
  ArrowRightIcon,
  CalendarBlankIcon,
  PlusIcon,
  TrashIcon,
} from '@phosphor-icons/react'
import { ar } from 'date-fns/locale'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Card } from '@/components/ui/card'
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
import { formatBytes, toDateKey, validateAttachment } from '@/lib/format'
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
  'relative inline-flex h-8.5 w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded-lg border border-input bg-background not-dark:bg-clip-padding px-[calc(--spacing(3)-1px)] text-start text-base leading-8.5 text-foreground shadow-xs/5 outline-none transition-shadow before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] not-focus-visible:not-aria-invalid:before:shadow-[0_1px_--theme(--color-black/4%)] focus-visible:border-ring focus-visible:aria-invalid:border-destructive/64 aria-invalid:border-destructive/36 disabled:pointer-events-none disabled:opacity-64 sm:h-7.5 sm:text-sm sm:leading-7.5 dark:bg-input/32 dark:not-focus-visible:not-aria-invalid:before:shadow-[0_-1px_--theme(--color-white/6%)]'

const REQUIRED_FIELD_LABELS: [keyof FormValues, string][] = [
  ['clientId', 'العميل'],
  ['sectorCode', 'القسم'],
  ['title', 'عنوان الطلب'],
  ['externalRef', 'المرجع الخارجي'],
  ['dueDate', 'تاريخ الاستحقاق'],
]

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
  const [createdRequisition, setCreatedRequisition] = useState<{
    id: number
    identifier: string
  } | null>(null)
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
    if (submitting || createdRequisition) return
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

  const dropzone = useFileDropzone(handleFiles, submitting || createdRequisition !== null)

  const removeFile = (index: number) => {
    setPendingFiles((prev) => prev.filter((_, i) => i !== index))
    setFileErrors([])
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

  const { errors, isSubmitted } = form.formState
  const missingFieldLabels = isSubmitted
    ? REQUIRED_FIELD_LABELS.filter(([name]) => Boolean(errors[name])).map(([, label]) => label)
    : []

  const uploadPendingFiles = async (
    target: { id: number },
    files: File[],
  ) => {
    const failedFiles: File[] = []
    const errors: string[] = []
    for (const file of files) {
      try {
        await api.requisitions.attachments.upload(target.id, file)
      } catch (error) {
        failedFiles.push(file)
        errors.push(
          `${file.name}: ${error instanceof Error ? error.message : 'تعذر رفع المرفق'}`,
        )
      }
    }
    setPendingFiles(failedFiles)
    setFileErrors(errors)
    return { succeeded: failedFiles.length === 0, firstError: errors[0] }
  }

  const onSubmit = async (values: FormValues) => {
    if (submitting || createdRequisition) return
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
        const createdRef = { id: created.id, identifier: created.identifier }
        setCreatedRequisition(createdRef)
        const { succeeded, firstError } = await uploadPendingFiles(createdRef, pendingFiles)
        if (!succeeded) {
          toast({
            title: `تم إنشاء الطلب لكن تعذر رفع بعض المرفقات`,
            description: firstError ?? undefined,
            variant: 'destructive',
          })
          return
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

  const handleRetryPendingFiles = async () => {
    if (!createdRequisition || pendingFiles.length === 0 || submitting) return
    setSubmitting(true)
    setServerError(null)
    try {
      const { succeeded, firstError } = await uploadPendingFiles(
        createdRequisition,
        pendingFiles,
      )
      if (!succeeded) {
        toast({
          title: 'تعذر رفع بعض المرفقات',
          description: firstError ?? undefined,
          variant: 'destructive',
        })
        return
      }
      navigate('/requisitions', {
        state: { createdIdentifier: createdRequisition.identifier },
      })
      void openDrawer(createdRequisition.id)
    } finally {
      setSubmitting(false)
    }
  }

  const openCreatedRequisition = () => {
    if (!createdRequisition) return
    navigate('/requisitions', {
      state: { createdIdentifier: createdRequisition.identifier },
    })
    void openDrawer(createdRequisition.id)
  }

  return (
    <div dir="rtl" className="mx-auto w-full max-w-screen-xl space-y-6">
      <header className="space-y-4">
        <nav aria-label="مسار التنقل" className="flex min-w-0 flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
          <Link
            to="/requisitions"
            className="inline-flex items-center gap-1 rounded-sm transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
          >
            <ArrowRightIcon aria-hidden="true" className="size-4" />
            الطلبات
          </Link>
          <span aria-hidden="true" className="text-muted-foreground/60">/</span>
          <span aria-current="page" className="text-foreground">طلب شراء جديد</span>
        </nav>
        <div className="min-w-0 space-y-2">
          <h1 className="text-2xl font-semibold text-foreground">طلب شراء جديد</h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            سيُولّد المعرف تلقائياً بصيغة S-[القسم]-[تسلسل] مثل: S-10-00001
          </p>
        </div>
      </header>

      {optionsError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          <span className="min-w-0 break-words">{optionsError}</span>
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
          className="min-w-0"
        >
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
            <aside
              className="min-w-0 lg:sticky lg:top-6 lg:col-start-2 lg:row-start-1"
              aria-labelledby="save-panel-heading"
            >
              <Card className="min-w-0">
                <div className="space-y-4 p-5 sm:p-6">
                  <h2 id="save-panel-heading" className="text-base font-semibold text-foreground">
                    حفظ الطلب
                  </h2>

                  {serverError && (
                    <p
                      role="alert"
                      className="break-words rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
                    >
                      {serverError}
                    </p>
                  )}

                  {missingFieldLabels.length > 0 && (
                    <div
                      role="alert"
                      className="space-y-1.5 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-destructive"
                    >
                      <p className="text-sm font-medium">الحقول المطلوبة ناقصة</p>
                      <ul className="list-inside list-disc space-y-0.5 text-xs">
                        {missingFieldLabels.map((label) => (
                          <li key={label}>{label}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {createdRequisition ? (
                    <div className="space-y-3">
                      <p className="text-sm leading-relaxed text-muted-foreground">
                        تم إنشاء الطلب{' '}
                        <span dir="ltr" className="font-medium text-foreground">
                          {createdRequisition.identifier}
                        </span>
                        {pendingFiles.length > 0
                          ? '، لكن تعذر رفع بعض المرفقات. أعد المحاولة أو افتح الطلب.'
                          : '.'}
                      </p>
                      <Button
                        type="button"
                        className="w-full"
                        onClick={() => void handleRetryPendingFiles()}
                        disabled={submitting || pendingFiles.length === 0}
                        loading={submitting}
                      >
                        إعادة رفع المرفقات ({pendingFiles.length})
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        className="w-full"
                        onClick={openCreatedRequisition}
                        disabled={submitting}
                      >
                        فتح الطلب
                      </Button>
                    </div>
                  ) : (
                    <>
                      <div className="space-y-2">
                        <Button
                          type="submit"
                          className="w-full"
                          disabled={submitting}
                          loading={submitting}
                        >
                          حفظ الطلب
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => navigate('/requisitions')}
                          disabled={submitting}
                          className="w-full"
                        >
                          إلغاء
                        </Button>
                      </div>

                      <p className="border-t pt-4 text-sm leading-relaxed text-muted-foreground">
                        يُحفظ الطلب كمسودة، ثم يمكنك إرساله للمراجعة من صفحة الطلب.
                      </p>
                    </>
                  )}
                </div>
              </Card>
            </aside>

            <main className="min-w-0 space-y-8 lg:col-start-1 lg:row-start-1">
              <section aria-labelledby="requisition-participants-heading" className="min-w-0 space-y-4">
                <h2 id="requisition-participants-heading" className="text-base font-semibold text-foreground">
                  الجهة والقسم
                </h2>
                <div className="grid grid-cols-1 items-start gap-x-10 gap-y-6 sm:grid-cols-2">
                  <FormField
                    control={form.control}
                    name="clientId"
                    rules={{ required: 'يرجى اختيار العميل' }}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-sm font-normal text-muted-foreground">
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
                        <FormLabel className="text-sm font-normal text-muted-foreground">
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
                        <FormDescription>يدخل في تكوين معرف الطلب.</FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
              </section>

              <section
                aria-labelledby="requisition-details-heading"
                className="min-w-0 space-y-4 border-t pt-6"
              >
                <h2 id="requisition-details-heading" className="text-base font-semibold text-foreground">
                  تفاصيل الطلب
                </h2>
                <div className="grid grid-cols-1 items-start gap-x-10 gap-y-6 sm:grid-cols-2">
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
                        <FormLabel className="text-sm font-normal text-muted-foreground">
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
                        <FormLabel className="text-sm font-normal text-muted-foreground">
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
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="receivedAt"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-sm font-normal text-muted-foreground">
                          تاريخ استلام الطلب
                        </FormLabel>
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
                                  !field.value && 'text-muted-foreground/72',
                                )}
                              >
                                <span dir="ltr" className="text-start tabular-nums">
                                  {field.value ? toDateKey(field.value) : 'اختر التاريخ'}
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
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="dueDate"
                    rules={{ required: 'يرجى تحديد تاريخ الاستحقاق' }}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-sm font-normal text-muted-foreground">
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
                                  !field.value && 'text-muted-foreground/72',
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
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="clientNotes"
                    render={({ field }) => (
                      <FormItem className="sm:col-span-2">
                        <FormLabel className="text-sm font-normal text-muted-foreground">
                          ملاحظات العميل
                        </FormLabel>
                        <FormControl>
                          <Textarea
                            {...field}
                            placeholder="أي تفاصيل إضافية وردت من العميل (اختياري)"
                            rows={4}
                          />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                </div>
              </section>

              <section
                aria-labelledby="requisition-attachments-heading"
                className="min-w-0 space-y-4 border-t pt-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 id="requisition-attachments-heading" className="text-base font-semibold text-foreground">
                    المرفقات
                  </h2>
                  <Input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    hidden
                    className="hidden"
                    aria-label="اختيار ملفات لإرفاقها بالطلب"
                    disabled={submitting || createdRequisition !== null}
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
                    disabled={submitting || createdRequisition !== null}
                    loading={submitting}
                  >
                    <PlusIcon aria-hidden="true" />
                    إضافة ملفات
                  </Button>
                </div>

                <div
                  {...dropzone.handlers}
                  aria-busy={submitting || undefined}
                  className={`min-w-0 rounded-xl border border-dashed p-4 transition-colors ${
                    dropzone.isDragOver ? 'border-primary bg-primary/5' : 'border-border'
                  }`}
                >
                  <p className="text-sm text-muted-foreground">
                    اسحب الملفات وأفلتها هنا أو استخدم زر «إضافة ملفات».
                  </p>

                  {fileErrors.length > 0 && (
                    <div role="alert" className="mt-4 space-y-2">
                      <ul className="space-y-2">
                        {fileErrors.map((error, index) => (
                          <li
                            key={index}
                            className="break-words rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
                          >
                            {error}
                          </li>
                        ))}
                      </ul>
                      {createdRequisition && pendingFiles.length > 0 && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => void handleRetryPendingFiles()}
                          disabled={submitting}
                          loading={submitting}
                        >
                          إعادة رفع المرفقات ({pendingFiles.length})
                        </Button>
                      )}
                    </div>
                  )}

                  {pendingFiles.length > 0 && (
                    <ul aria-label="الملفات المختارة" className="mt-4 divide-y divide-border">
                      {pendingFiles.map((file, index) => (
                        <li
                          key={`${file.name}-${file.size}-${index}`}
                          className="flex min-w-0 flex-wrap items-center gap-2 py-3"
                        >
                          <div className="min-w-0 flex-1">
                            <p dir="ltr" className="truncate text-start text-sm font-medium text-foreground">
                              {file.name}
                            </p>
                            <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                              {formatBytes(file.size)}
                            </p>
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() => removeFile(index)}
                            disabled={submitting}
                            className="text-destructive hover:text-destructive"
                          >
                            <TrashIcon aria-hidden="true" />
                            إزالة
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}

                  <p className="mt-3 border-t pt-3 text-xs text-muted-foreground">
                    PDF وWord وExcel وDWG وZIP وغيرها — الحد الأقصى 10 م.ب للملف الواحد
                  </p>
                </div>
              </section>
            </main>
          </div>
        </form>
      </Form>
    </div>
  )
}
