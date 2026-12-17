'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { WifiOff, RefreshCw, LayoutDashboard, TrendingUp, User } from 'lucide-react'
import { Button } from '@/components/ui/button'

const savedPages = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/progress', label: 'Progress', icon: TrendingUp },
  { href: '/profile', label: 'Profile', icon: User },
]

export function OfflineFallback() {
  const [online, setOnline] = useState(false)

  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    update()
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background px-6 py-12 text-center">
      <div className="mb-4 flex size-14 items-center justify-center rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400">
        <WifiOff className="size-7" aria-hidden="true" />
      </div>
      <h1 className="text-2xl font-bold tracking-tight">You are offline</h1>
      <p className="mt-2 max-w-sm text-sm text-muted-foreground">
        This page has not been saved on this device yet. Your saved pages still work without internet.
      </p>

      <nav aria-label="Saved pages" className="mt-6 grid w-full max-w-sm grid-cols-3 gap-3">
        {savedPages.map(({ href, label, icon: Icon }) => (
          <a
            key={href}
            href={href}
            className="flex flex-col items-center gap-2 rounded-2xl border border-border/60 bg-card p-4 text-sm font-medium transition-colors hover:bg-muted"
          >
            <Icon className="size-5 text-primary" aria-hidden="true" />
            {label}
          </a>
        ))}
      </nav>

      <Button className="mt-6 h-11 rounded-xl px-6" onClick={() => window.location.reload()}>
        <RefreshCw className="mr-2 size-4" aria-hidden="true" />
        {online ? 'Back online, reload' : 'Try again'}
      </Button>
      <Link href="/" className="mt-4 text-sm text-muted-foreground underline-offset-4 hover:underline">
        Go to home page
      </Link>
    </main>
  )
}
