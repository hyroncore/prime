import { Link, useNavigate } from 'react-router-dom'
import { UserForm } from '@/components/users/UserForm'
import { USER_FORM_TEXT } from '@/components/users/userFormConstants'

export function NewUserPage() {
  const navigate = useNavigate()

  return (
    <div dir="rtl" className="page mx-auto w-full max-w-3xl">
      <div className="space-y-2">
        <Link
          to="/users"
          className="inline-flex min-h-7 items-center rounded-md text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {USER_FORM_TEXT.back}
        </Link>
        <div>
          <h1 className="page-title">{USER_FORM_TEXT.title}</h1>
          <p className="page-subtitle">{USER_FORM_TEXT.subtitle}</p>
        </div>
      </div>

      <UserForm onCancel={() => navigate('/users')} />
    </div>
  )
}
