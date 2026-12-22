import type { Metadata } from 'next'
import { ResetPasswordScreen } from '@/components/reset-password-screen'

export const metadata: Metadata = {
  title: 'Reset password | GainAI',
  robots: { index: false, follow: false },
}

export default function ResetPasswordPage() {
  return <ResetPasswordScreen />
}
