import { useState } from 'react'
import { EyeIcon, EyeSlashIcon, WarningCircleIcon } from '@phosphor-icons/react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardPanel,
  CardTitle,
} from '@/components/ui/card'
import { Field, FieldLabel } from '@/components/ui/field'
import { Form } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group'
import { useToast } from '@/hooks/use-toast'
import { useAuthStore } from '@/store/useAuthStore'

export function LoginPage() {
  const login = useAuthStore((s) => s.login)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { toast } = useToast()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!username.trim() || !password) {
      setError('يرجى إدخال اسم المستخدم وكلمة المرور')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await login(username.trim(), password)
      toast({ title: 'تم تسجيل الدخول بنجاح' })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تسجيل الدخول')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <Card
        className="w-full max-w-sm"
        render={<Form onSubmit={handleSubmit} />}
      >
        <CardHeader>
          <CardTitle>Prime</CardTitle>
          <CardDescription>نظام تتبع طلبات الشراء — تسجيل الدخول</CardDescription>
        </CardHeader>

        <CardPanel className="flex flex-col gap-4">
          <Field>
            <FieldLabel>اسم المستخدم</FieldLabel>
            <Input
              dir="ltr"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="username"
            />
          </Field>

          <Field>
            <FieldLabel>كلمة المرور</FieldLabel>
            <InputGroup dir="ltr">
              <InputGroupInput
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
              <InputGroupAddon align="inline-end">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                >
                  {showPassword ? <EyeSlashIcon /> : <EyeIcon />}
                </Button>
              </InputGroupAddon>
            </InputGroup>
          </Field>

          {error && (
            <Alert variant="error">
              <WarningCircleIcon />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </CardPanel>

        <CardFooter>
          <Button
            type="submit"
            className="w-full"
            loading={busy}
            disabled={busy}
          >
            {busy ? 'جارٍ تسجيل الدخول...' : 'دخول'}
          </Button>
        </CardFooter>
      </Card>
    </div>
  )
}
