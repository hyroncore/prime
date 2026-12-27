import { Link, useNavigate } from 'react-router-dom'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useAuthStore } from '@/store/useAuthStore'
import { HEADER_TEXT } from './constants'
import { ThemeToggle } from './ThemeToggle'

interface UserMenuProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

function getInitial(displayName: string): string {
  const firstCharacter = Array.from(displayName.trim())[0]
  return firstCharacter ?? HEADER_TEXT.initialFallback
}

export function UserMenu({ open, onOpenChange }: UserMenuProps) {
  const user = useAuthStore((state) => state.user)
  const logout = useAuthStore((state) => state.logout)
  const navigate = useNavigate()

  if (!user) return null

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          aria-label={HEADER_TEXT.userMenu}
          title={HEADER_TEXT.userMenu}
          className="max-w-56"
        >
          <Avatar>
            <AvatarFallback className="text-sm font-semibold">
              {getInitial(user.displayName)}
            </AvatarFallback>
          </Avatar>
          <span className="hidden min-w-0 truncate text-sm font-medium sm:block">
            {user.displayName}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="px-3 py-2 font-normal">
            <p className="truncate text-sm font-semibold text-foreground">{user.displayName}</p>
            <p dir="ltr" className="mt-0.5 truncate text-start text-xs text-muted-foreground">
              @{user.username}
            </p>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/account">{HEADER_TEXT.account}</Link>
        </DropdownMenuItem>
        <ThemeToggle />
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onClick={handleLogout}
        >
          {HEADER_TEXT.logout}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
