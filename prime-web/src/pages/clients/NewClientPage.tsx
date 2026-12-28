import { Link } from 'react-router-dom'
import { ClientForm } from '@/components/clients/ClientForm'
import { CLIENT_FORM_TEXT } from '@/components/clients/clientFormConstants'

export function NewClientPage() {
  return (
    <main dir="rtl" className="mx-auto max-w-[560px] space-y-6">
      <header className="space-y-3">
        <Link
          to="/clients"
          className="inline-flex min-h-11 items-center rounded-md text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {CLIENT_FORM_TEXT.back}
        </Link>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{CLIENT_FORM_TEXT.title}</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">{CLIENT_FORM_TEXT.subtitle}</p>
        </div>
      </header>
      <ClientForm />
    </main>
  )
}
