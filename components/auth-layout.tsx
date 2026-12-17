'use client'

import { useEffect } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { useAuth } from '@/lib/auth-context'
import { AuthScreen } from './auth-screen'
import { ProfileSetup } from './profile-setup'

export function AuthLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, profileLoading, hasProfile } = useAuth()
  const router = useRouter()
  const pathname = usePathname()

  const protectedRoutes = ['/dashboard', '/food-scanner', '/body-scanner', '/progress', '/profile', '/download', '/install']
  const isProtectedRoute = protectedRoutes.some((route) => pathname?.startsWith(route))
  const isHomePage = pathname === '/'

  useEffect(() => {
    if (!loading && user && isHomePage) router.replace('/dashboard')
  }, [user, loading, isHomePage, router])

  const waitingForProfile = !!user && isProtectedRoute && profileLoading

  if (loading || (!!user && isHomePage) || waitingForProfile) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background" role="status" aria-live="polite">
        <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" aria-hidden="true" />
        <span className="text-sm text-muted-foreground">Loading GainAI…</span>
      </div>
    )
  }

  if (!user && isProtectedRoute) return <AuthScreen />
  if (user && !profileLoading && !hasProfile && isProtectedRoute) return <ProfileSetup />

  return <>{children}</>
}
