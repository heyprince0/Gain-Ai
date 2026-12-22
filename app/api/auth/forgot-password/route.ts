import { NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { passwordResetEmail } from "@/lib/password-reset-email"

// Sends a password reset email through Resend.
//
// Supabase makes the one-time recovery token (auth.admin.generateLink), and
// Resend delivers the email. The link opens /reset-password, where the token
// is checked and the new password is saved.
//
// Needs these server environment variables:
//   SUPABASE_SERVICE_ROLE_KEY  Supabase service role key (never expose it to the browser)
//   RESEND_API_KEY             Resend API key
//   RESEND_FROM_EMAIL          optional, defaults to "GainAI <noreply@gainai.space>"
//   NEXT_PUBLIC_SITE_URL       optional, the app's public address, e.g. https://gainai.space

const DEFAULT_FROM = "GainAI <noreply@gainai.space>"
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// One email per address per minute, and a cap per IP. Kept in memory, so it
// is a best-effort guard per server instance, not a hard limit.
const EMAIL_COOLDOWN_MS = 60 * 1000
const IP_WINDOW_MS = 15 * 60 * 1000
const IP_MAX_REQUESTS = 10
const lastSentByEmail = new Map<string, number>()
const requestsByIp = new Map<string, number[]>()

function isRateLimited(email: string, ip: string) {
  const now = Date.now()

  for (const [key, time] of lastSentByEmail) {
    if (now - time > EMAIL_COOLDOWN_MS) lastSentByEmail.delete(key)
  }
  const recentForIp = (requestsByIp.get(ip) ?? []).filter((time) => now - time < IP_WINDOW_MS)

  if (recentForIp.length >= IP_MAX_REQUESTS) return true
  recentForIp.push(now)
  requestsByIp.set(ip, recentForIp)

  if (lastSentByEmail.has(email)) return true
  lastSentByEmail.set(email, now)
  return false
}

// The reset link must point at our own site. It comes from configuration,
// not from the request's Host header, so a forged header cannot send the
// token to someone else's site.
function getSiteUrl(request: Request) {
  const configured =
    process.env.NEXT_PUBLIC_SITE_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "")
  return (configured || new URL(request.url).origin).replace(/\/+$/, "")
}

// The same answer whether or not an account exists, so this route cannot be
// used to find out which emails are registered.
const genericSuccess = () =>
  NextResponse.json({ ok: true, message: "If an account exists for that email, we sent a link to reset the password." })

export async function POST(request: Request) {
  let email = ""
  try {
    const body = await request.json()
    email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : ""
  } catch {
    return NextResponse.json({ error: { message: "Invalid request." } }, { status: 400 })
  }

  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    return NextResponse.json({ error: { message: "Please enter a valid email address." } }, { status: 400 })
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const resendApiKey = process.env.RESEND_API_KEY

  if (!supabaseUrl || !serviceRoleKey || !resendApiKey) {
    console.error("forgot-password: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and RESEND_API_KEY must be set.")
    return NextResponse.json(
      { error: { message: "Password reset is not available right now. Please try again later." } },
      { status: 500 }
    )
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown"
  if (isRateLimited(email, ip)) {
    return NextResponse.json(
      { error: { message: "Please wait a minute before asking for another reset email." } },
      { status: 429 }
    )
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const siteUrl = getSiteUrl(request)

  const { data, error } = await supabaseAdmin.auth.admin.generateLink({
    type: "recovery",
    email,
    options: { redirectTo: `${siteUrl}/reset-password` },
  })

  // No account for this email (or another lookup problem): answer the same
  // way as a sent email, and send nothing.
  const hashedToken = data?.properties?.hashed_token
  if (error || !hashedToken) {
    if (error && error.status !== 404 && !/not found/i.test(error.message)) {
      console.error("forgot-password: generateLink failed:", error.message)
    }
    return genericSuccess()
  }

  const resetUrl = `${siteUrl}/reset-password?token_hash=${encodeURIComponent(hashedToken)}&type=recovery`
  const { subject, html, text } = passwordResetEmail({ resetUrl, email, siteUrl })

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL || DEFAULT_FROM,
        to: [email],
        subject,
        html,
        text,
        tags: [{ name: "category", value: "password_reset" }],
      }),
    })

    if (!response.ok) {
      const detail = await response.text().catch(() => "")
      console.error(`forgot-password: Resend returned ${response.status}: ${detail}`)
      lastSentByEmail.delete(email)
      return NextResponse.json(
        { error: { message: "We could not send the email right now. Please try again in a moment." } },
        { status: 502 }
      )
    }
  } catch (sendError) {
    console.error("forgot-password: Resend request failed:", sendError)
    lastSentByEmail.delete(email)
    return NextResponse.json(
      { error: { message: "We could not send the email right now. Please try again in a moment." } },
      { status: 502 }
    )
  }

  return genericSuccess()
}
