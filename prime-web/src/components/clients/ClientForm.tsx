import { useEffect, useId, useMemo, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { Button } from '@/components/ui/button'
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
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { useAppStore } from '@/store/useAppStore'
import type { ClientDto } from '@/lib/types'
import { CLIENT_FORM_TEXT } from './clientFormConstants'
import { clientSchema, type ClientFormValues } from './clientSchema'

interface ClientFormProps {
  client?: ClientDto
  onSaved?: () => void
  onCancel?: () => void
}

const successToastClass =
  'border-green-200 bg-green-50 text-green-800 dark:border-green-900 dark:bg-green-950/60 dark:text-green-300'

export function ClientForm({ client, onSaved, onCancel }: ClientFormProps) {
  const navigate = useNavigate()
  const { toast } = useToast()
  const clients = useAppStore((state) => state.clients)
  const fetchClients = useAppStore((state) => state.fetchClients)
  const createClient = useAppStore((state) => state.createClient)
  const updateClient = useAppStore((state) => state.updateClient)
  const [serverError, setServerError] = useState<string | null>(null)
  const suggestionsId = useId()

  const form = useForm<ClientFormValues>({
    resolver: zodResolver(clientSchema),
    defaultValues: {
      name: client?.name ?? '',
      companyName: client?.companyName ?? '',
      isActive: client?.isActive ?? true,
      primaryContactName: client?.primaryContactName ?? '',
      primaryContactPhone: client?.primaryContactPhone ?? '',
      email: client?.email ?? '',
    },
    mode: 'onTouched',
    reValidateMode: 'onChange',
    shouldFocusError: true,
  })
  const { isSubmitting } = form.formState

  useEffect(() => {
    form.reset({
      name: client?.name ?? '',
      companyName: client?.companyName ?? '',
      isActive: client?.isActive ?? true,
      primaryContactName: client?.primaryContactName ?? '',
      primaryContactPhone: client?.primaryContactPhone ?? '',
      email: client?.email ?? '',
    })
    setServerError(null)
  }, [client, form])

  useEffect(() => {
    fetchClients().catch(() => {
      // suggestions are best-effort
    })
  }, [fetchClients])

  const companySuggestions = useMemo(
    () =>
      Array.from(
        new Set(clients.map((item) => item.companyName.trim()).filter(Boolean)),
      ).sort((a, b) => a.localeCompare(b, 'ar')),
    [clients],
  )

  const handleCancel = () => {
    if (onCancel) onCancel()
    else navigate('/clients')
  }

  const handleSubmit = async (values: ClientFormValues) => {
    setServerError(null)
    try {
      const body = {
        name: values.name,
        companyName: values.companyName,
        isActive: values.isActive,
        primaryContactName: values.primaryContactName || null,
        primaryContactPhone: values.primaryContactPhone || null,
        email: values.email || null,
      }
      if (client) {
        await updateClient(client.id, body)
        toast({ title: CLIENT_FORM_TEXT.updated, className: successToastClass })
      } else {
        await createClient(body)
        toast({ title: CLIENT_FORM_TEXT.saved, className: successToastClass })
      }
      if (onSaved) onSaved()
      else navigate('/clients')
    } catch (error) {
      setServerError(
        error instanceof Error
          ? error.message
          : client
            ? CLIENT_FORM_TEXT.updateFailed
            : CLIENT_FORM_TEXT.createFailed,
      )
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(handleSubmit)} noValidate className="space-y-6">
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel className="text-sm font-bold text-foreground">
                {CLIENT_FORM_TEXT.name}
              </FormLabel>
              <FormControl>
                <Input
                  {...field}
                  autoComplete="organization"
                  placeholder={CLIENT_FORM_TEXT.namePlaceholder}
                />
              </FormControl>
              <FormMessage role="alert" className="text-xs" />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="companyName"
          render={({ field }) => (
            <FormItem>
              <FormLabel className="text-sm font-bold text-foreground">
                {CLIENT_FORM_TEXT.companyName}
              </FormLabel>
              <FormControl>
                <Input
                  {...field}
                  list={suggestionsId}
                  autoComplete="off"
                  placeholder={CLIENT_FORM_TEXT.companyPlaceholder}
                />
              </FormControl>
              <datalist id={suggestionsId}>
                {companySuggestions.map((companyName) => (
                  <option key={companyName} value={companyName} />
                ))}
              </datalist>
              <FormDescription className="text-xs">
                {CLIENT_FORM_TEXT.companyHint}
              </FormDescription>
              <FormMessage role="alert" className="text-xs" />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="isActive"
          render={({ field }) => (
            <FormItem>
              <FormLabel className="text-sm font-bold text-foreground">
                {CLIENT_FORM_TEXT.status}
              </FormLabel>
              <Select
                value={field.value ? 'active' : 'inactive'}
                onValueChange={(value) => field.onChange(value === 'active')}
                itemToStringLabel={(value) =>
                  value === 'active'
                    ? CLIENT_FORM_TEXT.statusActive
                    : CLIENT_FORM_TEXT.statusInactive
                }
              >
                <FormControl>
                  <SelectTrigger ref={field.ref} onBlur={field.onBlur}>
                    <SelectValue />
                  </SelectTrigger>
                </FormControl>
                <SelectPopup>
                  <SelectItem value="active">{CLIENT_FORM_TEXT.statusActive}</SelectItem>
                  <SelectItem value="inactive">{CLIENT_FORM_TEXT.statusInactive}</SelectItem>
                </SelectPopup>
              </Select>
              <FormMessage role="alert" className="text-xs" />
            </FormItem>
          )}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="primaryContactName"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-sm font-bold text-foreground">
                  {CLIENT_FORM_TEXT.contactName}
                </FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    autoComplete="off"
                    placeholder={CLIENT_FORM_TEXT.contactNamePlaceholder}
                  />
                </FormControl>
                <FormMessage role="alert" className="text-xs" />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="primaryContactPhone"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-sm font-bold text-foreground">
                  {CLIENT_FORM_TEXT.contactPhone}
                </FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    dir="ltr"
                    type="tel"
                    autoComplete="off"
                    placeholder={CLIENT_FORM_TEXT.contactPhonePlaceholder}
                    className="text-start"
                  />
                </FormControl>
                <FormMessage role="alert" className="text-xs" />
              </FormItem>
            )}
          />
        </div>

        <FormField
          control={form.control}
          name="email"
          render={({ field }) => (
            <FormItem>
              <FormLabel className="text-sm font-bold text-foreground">
                {CLIENT_FORM_TEXT.email}
              </FormLabel>
              <FormControl>
                <Input
                  {...field}
                  dir="ltr"
                  type="email"
                  autoComplete="off"
                  placeholder={CLIENT_FORM_TEXT.emailPlaceholder}
                  className="text-start"
                />
              </FormControl>
              <FormMessage role="alert" className="text-xs" />
            </FormItem>
          )}
        />

        {serverError && (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
          >
            {serverError}
          </p>
        )}

        <div className="flex flex-col gap-3 pt-1 min-[480px]:flex-row">
          <Button
            type="submit"
            disabled={isSubmitting}
            aria-busy={isSubmitting}
            className="h-11 w-full bg-primary text-sm font-bold text-primary-foreground hover:bg-primary/90 min-[480px]:w-auto min-[480px]:min-w-36"
          >
            {isSubmitting ? CLIENT_FORM_TEXT.saving : CLIENT_FORM_TEXT.save}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={handleCancel}
            disabled={isSubmitting}
            className="h-11 w-full text-sm font-semibold min-[480px]:w-auto"
          >
            {CLIENT_FORM_TEXT.cancel}
          </Button>
        </div>
      </form>
    </Form>
  )
}
