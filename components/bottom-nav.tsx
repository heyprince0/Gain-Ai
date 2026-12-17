'use client'

import Link from 'next/link'
import {
  Activity,
  LayoutDashboard,
  ScanLine,
  TrendingUp,
  User,
  type LucideIcon,
} from 'lucide-react'
import { usePathname } from 'next/navigation'
import { useBottomNav } from '@/contexts/bottom-nav-context'
import { cn } from '@/lib/utils'

type NavItem = {
  icon: LucideIcon
  path: string
  label: string
}

const NAV_ITEMS: NavItem[] = [
  { icon: LayoutDashboard, path: '/dashboard', label: 'Home' },
  { icon: TrendingUp, path: '/progress', label: 'Progress' },
  { icon: Activity, path: '/body-scanner', label: 'Body' },
  { icon: User, path: '/profile', label: 'Profile' },
]

// Two items on each side of the center scan button
const LEFT_ITEMS = NAV_ITEMS.slice(0, 2)
const RIGHT_ITEMS = NAV_ITEMS.slice(2)

export function BottomNav() {
  const pathname = usePathname() ?? ''
  const { showBottomNav } = useBottomNav()

  if (!showBottomNav) return null

  // Highlight parent route on child pages too (e.g. /progress/weekly)
  const isActive = (path: string) => pathname === path || pathname.startsWith(`${path}/`)
  const scanActive = isActive('/food-scanner')

  return (
    // z-40 keeps the bar under dialogs and sheets (z-50), so it never covers their buttons
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 pb-[max(12px,env(safe-area-inset-bottom))]">
      <nav
        aria-label="Primary navigation"
        className="pointer-events-auto relative flex h-[68px] w-full max-w-[440px] items-center justify-between rounded-[28px] border border-border bg-background/90 px-3 shadow-[0_8px_24px_rgba(0,0,0,0.12)] backdrop-blur-xl dark:shadow-[0_8px_24px_rgba(0,0,0,0.4)]"
      >
        {LEFT_ITEMS.map((item) => (
          <NavLink key={item.path} {...item} active={isActive(item.path)} />
        ))}

        {/* Space reserved for the center scan button */}
        <div aria-hidden className="w-[60px] shrink-0" />

        {RIGHT_ITEMS.map((item) => (
          <NavLink key={item.path} {...item} active={isActive(item.path)} />
        ))}

        {/* Center button: food scanner */}
        <Link
          href="/food-scanner"
          aria-label="Scan food"
          aria-current={scanActive ? 'page' : undefined}
          className={cn(
            'absolute -top-[22px] left-1/2 z-10 flex size-[58px] -translate-x-1/2 items-center justify-center rounded-full border-4 border-background bg-gradient-to-br from-[#00ff88] to-[#00cc6a] text-black shadow-[0_8px_24px_rgba(0,204,106,0.45)] transition-transform duration-200 hover:scale-105 active:scale-95',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
            'motion-reduce:transition-none motion-reduce:hover:scale-100 motion-reduce:active:scale-100',
            scanActive && 'ring-2 ring-primary/40 ring-offset-2 ring-offset-background'
          )}
        >
          <ScanLine size={26} strokeWidth={2.25} aria-hidden="true" />
        </Link>
      </nav>
    </div>
  )
}

function NavLink({ icon: Icon, active, label, path }: NavItem & { active: boolean }) {
  return (
    <Link
      href={path}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex h-[52px] w-[60px] flex-col items-center justify-center gap-1 rounded-2xl transition-colors duration-200',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60',
        active
          ? 'bg-primary/12 text-primary'
          : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
      )}
    >
      <Icon size={22} strokeWidth={active ? 2.5 : 2} aria-hidden="true" />
      <span className={cn('text-[11px] leading-none tracking-tight', active ? 'font-semibold' : 'font-medium')}>
        {label}
      </span>
    </Link>
  )
}
