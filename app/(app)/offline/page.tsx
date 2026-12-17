import type { Metadata } from 'next'
import { OfflineFallback } from '@/components/offline-fallback'

export const metadata: Metadata = {
  title: 'Offline | GainAI',
}

// Shown by the service worker when a page is opened without internet
// and that page has not been saved on this device yet
export default function OfflinePage() {
  return <OfflineFallback />
}
