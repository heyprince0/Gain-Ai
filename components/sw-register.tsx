'use client'

import { useEffect } from 'react'

export function ServiceWorkerRegister() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return

    // Only reload when an existing worker is replaced by a new version.
    // On the very first visit there is no controller yet, and reloading
    // would make the page flash for no reason.
    const hadController = Boolean(navigator.serviceWorker.controller)
    let refreshing = false
    const handleControllerChange = () => {
      if (refreshing || !hadController) return
      refreshing = true
      window.location.reload()
    }

    let registration: ServiceWorkerRegistration | undefined
    // Ask the worker to save every page (and refresh old copies), so the
    // whole app opens offline, not only the pages visited before
    const refreshSavedPages = () => {
      void navigator.serviceWorker.ready.then((ready) => {
        ready.active?.postMessage({ type: 'REFRESH_PAGES' })
      })
    }
    const updateWhenOnline = () => {
      if (registration) void registration.update()
      refreshSavedPages()
    }
    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange)
    window.addEventListener('online', updateWhenOnline)
    void navigator.serviceWorker.register('/sw.js').then((value) => {
      registration = value
      if (navigator.onLine) {
        void registration.update()
        refreshSavedPages()
      }
    }).catch((error) => {
      console.error('Service worker registration failed:', error)
    })

    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange)
      window.removeEventListener('online', updateWhenOnline)
    }
  }, [])

  return null
}
