'use client'

import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { supabaseBrowser } from '@/lib/supabase-browser'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ArrowLeft, CheckCircle2, Eye, EyeOff, KeyRound, Loader2, TriangleAlert } from 'lucide-react'

const inputClass =
  'w-full rounded-lg border border-input bg-background px-3 py-2.5 text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/30 disabled:opacity-60'

function friendlyResetError(message: string) {
  const text = message.toLowerCase()
  if (text.includes('expired') || text.includes('invalid') || text.includes('otp')) return 'expired'
  if (text.includes('different from the old')) return 'Your new password must be different from your old one.'
  if (text.includes('weak') || text.includes('at least')) return 'That password is too weak. Use at least 8 characters with letters and numbers.'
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

type Status = 'checking' | 'ready' | 'invalid' | 'done'

export function ResetPasswordScreen() {
  const router = useRouter()
  const [status, setStatus] = useState<Status>('checking')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  // The token from the email link. It is used only when the user saves the
  // new password, so mail scanners that open the link do not use it up.
  const tokenHash = useRef<string | null>(null)
  const verified = useRef(false)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const token = params.get('token_hash')
    const type = params.get('type')
    if (token && type === 'recovery') {
      tokenHash.current = token
      setStatus('ready')
    } else {
      setStatus('invalid')
    }
  }, [])

  const mismatch = confirm.length > 0 && password !== confirm

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    if (password.length < 8) {
      setError('Use at least 8 characters.')
      return
    }
    if (password !== confirm) {
      setError('The two passwords do not match.')
      return
    }

    setSaving(true)
    try {
      if (!verified.current) {
        const { error: verifyError } = await supabaseBrowser.auth.verifyOtp({
          token_hash: tokenHash.current ?? '',
          type: 'recovery',
        })
        if (verifyError) throw verifyError
        verified.current = true
        // The token is used now; take it out of the address bar and history.
        window.history.replaceState(null, '', '/reset-password')
      }

      const { error: updateError } = await supabaseBrowser.auth.updateUser({ password })
      if (updateError) throw updateError
      setStatus('done')
    } catch (err) {
      const friendly = friendlyResetError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
      if (friendly === 'expired' && !verified.current) setStatus('invalid')
      else setError(friendly === 'expired' ? 'Something went wrong. Please try again.' : friendly)
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-background to-muted p-4">
      <BrandHeader />
      <Card className="w-full max-w-md shadow-xl shadow-primary/5">
        {status === 'checking' && (
          <CardContent className="flex flex-col items-center gap-3 py-10" role="status" aria-live="polite">
            <Loader2 className="size-6 animate-spin text-primary" aria-hidden="true" />
            <span className="text-sm text-muted-foreground">Checking your link…</span>
          </CardContent>
        )}

        {status === 'invalid' && (
          <>
            <CardHeader className="text-center">
              <span className="mx-auto mb-2 grid size-12 place-items-center rounded-2xl bg-destructive/10 text-destructive">
                <TriangleAlert className="size-6" aria-hidden="true" />
              </span>
              <CardTitle className="text-2xl">This link no longer works</CardTitle>
              <CardDescription>
                Reset links expire after 1 hour and can be used only once. Ask for a new one and use the latest email.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button asChild className="h-11 w-full font-semibold">
                <Link href="/dashboard?forgot=1">Send a new reset link</Link>
              </Button>
            </CardContent>
          </>
        )}

        {status === 'done' && (
          <>
            <CardHeader className="text-center">
              <span className="mx-auto mb-2 grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
                <CheckCircle2 className="size-6" aria-hidden="true" />
              </span>
              <CardTitle className="text-2xl">Password updated</CardTitle>
              <CardDescription>Your new password is saved, and you are signed in.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button onClick={() => router.replace('/dashboard')} className="h-11 w-full font-semibold">
                Go to dashboard
              </Button>
            </CardContent>
          </>
        )}

        {status === 'ready' && (
          <>
            <CardHeader className="text-center">
              <span className="mx-auto mb-2 grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
                <KeyRound className="size-6" aria-hidden="true" />
              </span>
              <CardTitle className="text-2xl">Choose a new password</CardTitle>
              <CardDescription>Use at least 8 characters. You will be signed in after you save it.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label htmlFor="new-password" className="mb-1 block text-sm font-medium">New password</label>
                  <div className="relative">
                    <input
                      id="new-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="At least 8 characters"
                      minLength={8}
                      className={`${inputClass} pr-11`}
                      required
                      autoFocus
                      disabled={saving}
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
                </div>
                <div>
                  <label htmlFor="confirm-password" className="mb-1 block text-sm font-medium">Confirm new password</label>
                  <input
                    id="confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirm}
                    onChange={(event) => setConfirm(event.target.value)}
                    placeholder="Type it again"
                    className={inputClass}
                    aria-invalid={mismatch}
                    aria-describedby={mismatch ? 'confirm-hint' : undefined}
                    required
                    disabled={saving}
                  />
                  {mismatch && <p id="confirm-hint" className="mt-1 text-xs text-destructive">The passwords do not match yet.</p>}
                </div>

                {error && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}

                <Button type="submit" disabled={saving} className="h-11 w-full font-semibold">
                  {saving ? <><Loader2 className="mr-2 size-4 animate-spin" />Saving…</> : 'Save new password'}
                </Button>
              </form>
            </CardContent>
          </>
        )}
      </Card>
      <Link href="/" className="mt-6 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden="true" /> Back to home
      </Link>
    </main>
  )
}
