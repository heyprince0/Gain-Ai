'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useAuth } from '@/lib/auth-context'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ArrowLeft, Eye, EyeOff, Loader2, MailCheck } from 'lucide-react'

const inputClass =
  'w-full rounded-lg border border-input bg-background px-3 py-2.5 text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/30 disabled:opacity-60'

// Supabase error messages are short and technical; make the common ones friendlier
function friendlyAuthError(message: string) {
  const text = message.toLowerCase()
  if (text.includes('invalid login credentials')) return 'That email and password do not match. Please try again.'
  if (text.includes('email not confirmed')) return 'Please confirm your email first. Check your inbox for the link we sent.'
  if (text.includes('already registered')) return 'An account with this email already exists. Try signing in instead.'
  if (text.includes('failed to fetch') || text.includes('network')) return 'Could not reach the server. Check your connection and try again.'
  return message
}

function BrandHeader() {
  return (
    <Link href='/' className='mb-6 flex items-center justify-center gap-2' aria-label='GainAI home'>
      <Image src='/logo.png' alt='' width={40} height={40} className='size-10 object-contain' priority />
      <span className='text-xl font-bold tracking-tight text-foreground'>Gain<span className='text-primary'>AI</span></span>
    </Link>
  )
}

type SignUpStep = 'email' | 'password'

export function AuthScreen() {
  const { signUp, signIn } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [isSignUp, setIsSignUp] = useState(false)
  const [step, setStep] = useState<SignUpStep>('email')
  const [confirmationSent, setConfirmationSent] = useState(false)
  const [online, setOnline] = useState(true)
  const [showPassword, setShowPassword] = useState(false)
  const [forgotMode, setForgotMode] = useState(false)
  const [resetSent, setResetSent] = useState(false)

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

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('signup') === '1') setIsSignUp(true)
    if (params.get('forgot') === '1') setForgotMode(true)
  }, [])

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    if (isSignUp && step === 'email') {
      setStep('password')
      return
    }

    setLoading(true)
    try {
      if (isSignUp) {
        await signUp(email, password)
        setConfirmationSent(true)
      } else {
        await signIn(email, password)
      }
    } catch (err) {
      setError(err instanceof Error ? friendlyAuthError(err.message) : 'Something went wrong. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const handleForgotSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      const response = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok) throw new Error(data?.error?.message || 'We could not send the email. Please try again.')
      setResetSent(true)
    } catch (err) {
      setError(err instanceof Error ? friendlyAuthError(err.message) : 'Something went wrong. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const openForgot = () => {
    setForgotMode(true)
    setResetSent(false)
    setError('')
  }

  const closeForgot = () => {
    setForgotMode(false)
    setResetSent(false)
    setError('')
    setIsSignUp(false)
    setStep('email')
  }

  const beginSignUp = () => {
    setIsSignUp(true)
    setStep('email')
    setError('')
    setConfirmationSent(false)
  }

  if (confirmationSent) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-background to-muted p-4">
        <BrandHeader />
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <span className="mx-auto mb-2 grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
              <MailCheck className="size-6" aria-hidden="true" />
            </span>
            <CardTitle className="text-2xl">Check your email</CardTitle>
            <CardDescription>
              We sent a confirmation link to <span className="font-medium text-foreground">{email}</span>. Open it to finish creating your account.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-center text-sm text-muted-foreground">
            <p>Can&apos;t find it? Check your spam folder.</p>
            <button
              type="button"
              onClick={() => { setConfirmationSent(false); setIsSignUp(false); setStep('email') }}
              className="font-medium text-primary hover:underline"
            >
              Back to sign in
            </button>
          </CardContent>
        </Card>
      </main>
    )
  }

  if (forgotMode && resetSent) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-background to-muted p-4">
        <BrandHeader />
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <span className="mx-auto mb-2 grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
              <MailCheck className="size-6" aria-hidden="true" />
            </span>
            <CardTitle className="text-2xl">Check your email</CardTitle>
            <CardDescription>
              If an account exists for <span className="font-medium text-foreground">{email}</span>, we sent a link to reset your password. It expires in 1 hour.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-center text-sm text-muted-foreground">
            <p>Can&apos;t find it? Check your spam folder, or wait a minute and send it again.</p>
            <button
              type="button"
              onClick={() => { setResetSent(false); setError('') }}
              className="block w-full font-medium text-primary hover:underline"
            >
              Send it again
            </button>
            <button type="button" onClick={closeForgot} className="block w-full font-medium text-primary hover:underline">
              Back to sign in
            </button>
          </CardContent>
        </Card>
      </main>
    )
  }

  if (forgotMode) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-background to-muted p-4">
        <BrandHeader />
        <Card className="w-full max-w-md shadow-xl shadow-primary/5">
          <CardHeader className="text-center">
            <CardTitle className="text-2xl">Forgot your password?</CardTitle>
            <CardDescription>Enter your account email and we will send you a link to choose a new one.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleForgotSubmit} className="space-y-4">
              <div>
                <label htmlFor="forgot-email" className="mb-1 block text-sm font-medium">Email</label>
                <input
                  id="forgot-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  className={inputClass}
                  required
                  autoFocus
                  disabled={loading}
                />
              </div>

              {error && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}

              {!online && <p role="status" className="text-sm text-muted-foreground">Internet is required to reset your password.</p>}
              <Button type="submit" disabled={loading || !online} className="h-11 w-full font-semibold">
                {loading ? <><Loader2 className="mr-2 size-4 animate-spin" />Sending…</> : 'Send reset link'}
              </Button>

              <button type="button" onClick={closeForgot} className="flex w-full items-center justify-center gap-2 text-sm text-muted-foreground hover:text-foreground">
                <ArrowLeft className="size-4" /> Back to sign in
              </button>
            </form>
          </CardContent>
        </Card>
      </main>
    )
  }

  const signupEmailStep = isSignUp && step === 'email'

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-background to-muted p-4">
      <BrandHeader />
      <Card className="w-full max-w-md shadow-xl shadow-primary/5">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl">{isSignUp ? 'Create your GainAI account' : 'Welcome back'}</CardTitle>
          <CardDescription>
            {signupEmailStep ? 'Step 1 of 2 · Start with your email' : isSignUp ? 'Step 2 of 2 · Choose a password' : 'Sign in to continue your fitness journey'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            {(!isSignUp || signupEmailStep) && (
              <div>
                <label htmlFor="auth-email" className="mb-1 block text-sm font-medium">Email</label>
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  className={inputClass}
                  required
                  autoFocus
                  disabled={loading}
                />
              </div>
            )}
            {(!isSignUp || !signupEmailStep) && (
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label htmlFor="auth-password" className="block text-sm font-medium">Password</label>
                  {!isSignUp && (
                    <button type="button" onClick={openForgot} className="text-sm font-medium text-primary hover:underline">
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={isSignUp ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder={isSignUp ? 'At least 8 characters' : 'Your password'}
                    minLength={8}
                    className={`${inputClass} pr-11`}
                    aria-describedby={isSignUp ? 'auth-password-hint' : undefined}
                    required
                    autoFocus={isSignUp}
                    disabled={loading}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
                {isSignUp && (
                  <p id="auth-password-hint" className={`mt-1 text-xs ${password.length > 0 && password.length < 8 ? 'text-destructive' : 'text-muted-foreground'}`}>
                    {password.length > 0 && password.length < 8 ? `${8 - password.length} more character${8 - password.length === 1 ? '' : 's'} needed` : 'Use at least 8 characters.'}
                  </p>
                )}
              </div>
            )}

            {error && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}

            {!online && <p role="status" className="text-sm text-muted-foreground">Internet is required to sign in or create an account.</p>}
            <Button type="submit" disabled={loading || !online} className="h-11 w-full font-semibold">
              {loading ? <><Loader2 className="mr-2 size-4 animate-spin" />{isSignUp ? 'Creating account…' : 'Signing in…'}</> : signupEmailStep ? 'Continue' : isSignUp ? 'Create account' : 'Sign in'}
            </Button>

            {isSignUp && step === 'password' && (
              <button type="button" onClick={() => setStep('email')} className="flex w-full items-center justify-center gap-2 text-sm text-muted-foreground hover:text-foreground">
                <ArrowLeft className="size-4" /> Change email ({email})
              </button>
            )}

            <div className="text-center text-sm">
              <span className="text-muted-foreground">{isSignUp ? 'Already have an account? ' : "Don’t have an account? "}</span>
              <button type="button" onClick={() => isSignUp ? (setIsSignUp(false), setStep('email')) : beginSignUp()} className="font-medium text-primary hover:underline">
                {isSignUp ? 'Sign in' : 'Sign up'}
              </button>
            </div>
          </form>
        </CardContent>
      </Card>
      <Link href="/" className="mt-6 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden="true" /> Back to home
      </Link>
    </main>
  )
}
