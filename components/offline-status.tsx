'use client'

import { Badge } from '@/components/ui/badge'
import { CloudOff } from 'lucide-react'
import { useNetworkStatus } from '@/lib/use-network-status'

// Shown only while offline, so it stands out when it matters
export function OfflineStatus() {
  const online = useNetworkStatus()

  return (
    <span role="status" aria-live="polite">
      {!online && (
        <Badge
          variant="outline"
          className="gap-1.5 rounded-full border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs text-amber-700 dark:text-amber-400"
          title="You are offline. Saved data is shown and changes will need a connection."
        >
          <CloudOff aria-hidden="true" />
          Offline
        </Badge>
      )}
    </span>
  )
}
