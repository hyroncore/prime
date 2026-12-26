import { useEffect, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, type FieldErrors } from 'react-hook-form'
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
import { Input } from '@base-ui/react/input'
import { Radio } from '@base-ui/react/radio'
import { RadioGroup } from '@base-ui/react/radio-group'
import { Switch } from '@base-ui/react/switch'
import { Card } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useToast } from '@/hooks/use-toast'
import { useAppStore } from '@/store/useAppStore'
import { USER_FORM_TEXT } from './userFormConstants'
import { userSchema, type UserFormValues } from './userSchema'
import { ManagerAssignmentSelect } from './ManagerAssignmentSelect'

type UserFormTab = 'account' | 'roles' | 'settings'
type UserFormField = keyof UserFormValues

const FIELD_TABS: Record<UserFormField, UserFormTab> = {
  username: 'account',
  displayName: 'account',
  password: 'account',
  role: 'roles',
  active: 'settings',
  managerId: 'settings',
}

const FIELD_ORDER = Object.keys(FIELD_TABS) as UserFormField[]

export function UserForm({ onCancel }: { onCancel: () => void }) {
  const createUser = useAppStore((state) => state.createUser)
  const { toast } = useToast()
  const [showPassword, setShowPassword] = useState(false)
  const [activeTab, setActiveTab] = useState<UserFormTab>('account')
  const [focusAfterTabChange, setFocusAfterTabChange] = useState<UserFormField | null>(null)

  const form = useForm<UserFormValues>({
    resolver: zodResolver(userSchema),
    defaultValues: {
      username: '',
      displayName: '',
      password: '',
      role: 'standard',
      active: true,
      managerId: '',
    },
    mode: 'onTouched',
    reValidateMode: 'onChange',
    shouldFocusError: false,
  })
  const { isSubmitting } = form.formState
  const { setFocus } = form
  const password = form.watch('password')
  const role = form.watch('role')

  useEffect(() => {
    if (!focusAfterTabChange) return
    setFocus(focusAfterTabChange)
    setFocusAfterTabChange(null)
  }, [activeTab, focusAfterTabChange, setFocus])

  const handleSubmit = async (values: UserFormValues) => {
    try {
      await createUser(values)
      toast({
        title: USER_FORM_TEXT.saved,
        className:
          'border-green-200 bg-green-50 text-green-800 dark:border-green-900 dark:bg-green-950/60 dark:text-green-300',
      })
      onCancel()
    } catch (error) {
      form.setError('username', {
        type: 'server',
        message: error instanceof Error ? error.message : USER_FORM_TEXT.createFailed,
      })
      setActiveTab('account')
      setFocusAfterTabChange('username')
    }
  }

  const handleInvalid = (errors: FieldErrors<UserFormValues>) => {
    const firstInvalidField = FIELD_ORDER.find((field) => errors[field])
    if (!firstInvalidField) return
    setActiveTab(FIELD_TABS[firstInvalidField])
    setFocusAfterTabChange(firstInvalidField)
  }

  const passwordChecks = [
    { key: 'length', passed: password.length >= 8 },
    { key: 'letter', passed: /[A-Za-z]/.test(password) },
    { key: 'number', passed: /[0-9]/.test(password) },
  ] as const

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(handleSubmit, handleInvalid)}
        noValidate
        className="min-w-0"
      >
        <Card className="shadow-none">
          <Tabs
            value={activeTab}
            onValueChange={(value) => setActiveTab(value as UserFormTab)}
          >
            <div className="border-b border-border px-3 pt-3 sm:px-5 sm:pt-4">
              <TabsList
                variant="underline"
                className="w-full justify-stretch"
                aria-label={USER_FORM_TEXT.tabsLabel}
              >
                <TabsTrigger type="button" value="account" className="min-w-0 flex-1 px-2">
                  {USER_FORM_TEXT.tabs.account}
                </TabsTrigger>
                <TabsTrigger type="button" value="roles" className="min-w-0 flex-1 px-2">
                  {USER_FORM_TEXT.tabs.roles}
                </TabsTrigger>
                <TabsTrigger type="button" value="settings" className="min-w-0 flex-1 px-2">
                  {USER_FORM_TEXT.tabs.settings}
                </TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="account" className="p-4 sm:p-6">
              <div className="max-w-2xl space-y-5">
                <FormField
                  control={form.control}
                  name="username"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{USER_FORM_TEXT.username}</FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          dir="ltr"
                          autoComplete="username"
                          autoCapitalize="none"
                          spellCheck={false}
                          placeholder={USER_FORM_TEXT.usernamePlaceholder}
                          className="h-11 text-sm"
                        />
                      </FormControl>
                      <FormDescription>{USER_FORM_TEXT.usernameHint}</FormDescription>
                      <FormMessage role="alert" />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="displayName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{USER_FORM_TEXT.displayName}</FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          dir="auto"
                          autoComplete="name"
                          placeholder={USER_FORM_TEXT.displayNamePlaceholder}
                          className="h-11 text-sm"
                        />
                      </FormControl>
                      <FormDescription>{USER_FORM_TEXT.displayNameHint}</FormDescription>
                      <FormMessage role="alert" />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="password"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{USER_FORM_TEXT.password}</FormLabel>
                      <div className="relative" dir="rtl">
                        <FormControl>
                          <Input
                            {...field}
                            dir="ltr"
                            type={showPassword ? 'text' : 'password'}
                            autoComplete="new-password"
                            placeholder={USER_FORM_TEXT.passwordPlaceholder}
                            className="h-11 pe-24 text-sm"
                          />
                        </FormControl>
                        <button
                          type="button"
                          onClick={() => setShowPassword((visible) => !visible)}
                          aria-label={
                            showPassword ? USER_FORM_TEXT.hidePassword : USER_FORM_TEXT.showPassword
                          }
                          className="absolute inset-y-0 end-2 rounded-md px-2 text-xs font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {showPassword ? USER_FORM_TEXT.hidePassword : USER_FORM_TEXT.showPassword}
                        </button>
                      </div>
                      <FormDescription>{USER_FORM_TEXT.passwordHint}</FormDescription>
                      <ul
                        className="flex flex-wrap gap-x-4 gap-y-2 text-xs"
                        aria-label={USER_FORM_TEXT.passwordRequirements}
                      >
                        {passwordChecks.map(({ key, passed }) => (
                          <li
                            key={key}
                            className={passed ? 'font-medium text-foreground' : 'text-muted-foreground'}
                          >
                            <span
                              className={
                                passed
                                  ? 'me-1.5 rounded bg-primary/10 px-1 py-0.5 text-primary'
                                  : 'me-1.5 rounded bg-muted px-1 py-0.5'
                              }
                            >
                              {passed ? USER_FORM_TEXT.requirementMet : USER_FORM_TEXT.requirementNeeded}
                            </span>{' '}
                            {USER_FORM_TEXT.passwordChecks[key]}
                          </li>
                        ))}
                      </ul>
                      <FormMessage role="alert" />
                    </FormItem>
                  )}
                />
              </div>
            </TabsContent>

            <TabsContent value="roles" className="p-4 sm:p-6">
              <FormField
                control={form.control}
                name="role"
                render={({ field, fieldState }) => (
                  <FormItem>
                    <p id="role-label" className="text-sm font-medium text-foreground">
                      {USER_FORM_TEXT.role}
                    </p>
                    <RadioGroup
                      value={field.value}
                      onValueChange={field.onChange}
                      onBlur={field.onBlur}
                      aria-labelledby="role-label"
                      aria-invalid={fieldState.invalid}
                      aria-describedby={fieldState.error ? 'role-error' : undefined}
                      className="mt-3 grid gap-3 sm:grid-cols-3"
                    >
                      {(['standard', 'admin', 'system_manager'] as const).map((roleOption) => {
                        const option = USER_FORM_TEXT.roles[roleOption]
                        const id = `role-${roleOption}`
                        const selected = field.value === roleOption
                        return (
                          <label
                            key={roleOption}
                            htmlFor={id}
                            className={`flex min-h-28 cursor-pointer items-start gap-3 rounded-lg border p-4 text-start transition-colors focus-within:ring-2 focus-within:ring-ring ${
                              selected
                                ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                                : 'border-border hover:bg-muted/40'
                            }`}
                          >
                            <Radio.Root
                              id={id}
                              value={roleOption}
                              aria-labelledby={`${id}-label`}
                              aria-describedby={`${id}-description`}
                              className="relative mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-full border border-input bg-background focus-visible:ring-2 focus-visible:ring-ring data-checked:border-primary data-checked:bg-primary"
                            >
                              <Radio.Indicator className="absolute inset-0 flex items-center justify-center">
                                <span className="size-1.5 rounded-full bg-primary-foreground" />
                              </Radio.Indicator>
                            </Radio.Root>
                            <span className="min-w-0 space-y-1.5">
                              <span id={`${id}-label`} className="block text-sm font-semibold">
                                {option.label}
                              </span>
                              <span
                                id={`${id}-description`}
                                className="block text-xs leading-5 text-muted-foreground"
                              >
                                {option.description}
                              </span>
                            </span>
                          </label>
                        )
                      })}
                    </RadioGroup>
                    <FormMessage id="role-error" role="alert" className="mt-2" />
                  </FormItem>
                )}
              />
            </TabsContent>

            <TabsContent value="settings" className="p-4 sm:p-6">
              <div className="max-w-2xl space-y-6">
                {role === 'standard' && (
                  <FormField
                    control={form.control}
                    name="managerId"
                    render={({ field }) => (
                      <FormItem>
                        <ManagerAssignmentSelect
                          value={field.value}
                          onChange={field.onChange}
                          copy={{
                            label: USER_FORM_TEXT.manager,
                            placeholder: USER_FORM_TEXT.managerPlaceholder,
                            loading: USER_FORM_TEXT.managerLoading,
                            unassigned: USER_FORM_TEXT.managerUnassigned,
                            hint: USER_FORM_TEXT.managerHint,
                            loadFailed: USER_FORM_TEXT.managerLoadFailed,
                            retry: USER_FORM_TEXT.managerRetry,
                            noneAvailable: USER_FORM_TEXT.managerNoneAvailable,
                          }}
                        />
                        <FormMessage role="alert" />
                      </FormItem>
                    )}
                  />
                )}

                <FormField
                  control={form.control}
                  name="active"
                  render={({ field }) => (
                    <FormItem>
                      <div className="flex min-h-14 items-center justify-between gap-4 rounded-lg border border-border px-4 py-3">
                        <div className="space-y-1">
                          <p id="active-label" className="text-sm font-medium text-foreground">
                            {USER_FORM_TEXT.active}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {field.value ? USER_FORM_TEXT.activeOn : USER_FORM_TEXT.activeOff}
                          </p>
                        </div>
                        <Switch.Root
                          checked={field.value}
                          onCheckedChange={field.onChange}
                          onBlur={field.onBlur}
                          aria-labelledby="active-label"
                          className="inline-flex h-6 w-11 shrink-0 items-center rounded-full bg-input p-0.5 transition-colors focus-visible:ring-2 focus-visible:ring-ring data-checked:bg-primary data-disabled:opacity-60"
                        >
                          <Switch.Thumb className="size-5 rounded-full bg-background shadow-sm transition-transform rtl:data-checked:-translate-x-5 data-checked:translate-x-5" />
                        </Switch.Root>
                      </div>
                      <FormMessage role="alert" />
                    </FormItem>
                  )}
                />
              </div>
            </TabsContent>
          </Tabs>

          <div className="sticky bottom-0 z-10 border-t border-border bg-background/95 p-4 backdrop-blur sm:static sm:px-6">
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="ghost"
                onClick={onCancel}
                disabled={isSubmitting}
                className="min-h-11 w-full sm:w-auto"
              >
                {USER_FORM_TEXT.cancel}
              </Button>
              <Button
                type="submit"
                disabled={isSubmitting}
                aria-busy={isSubmitting}
                className="min-h-11 w-full sm:min-w-36 sm:w-auto"
              >
                {isSubmitting ? USER_FORM_TEXT.saving : USER_FORM_TEXT.save}
              </Button>
            </div>
          </div>
        </Card>
      </form>
    </Form>
  )
}
