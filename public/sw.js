// GainAI service worker: makes every app page open without internet.
//
// - App pages (HTML) are saved in advance, together with the scripts, styles,
//   fonts and images they need, so a page opens offline even if it was never
//   visited on this device.
// - Pages are network-first: online you always get the latest version, and the
//   saved copy is refreshed. Offline (or on a very slow network) the saved copy
//   is shown.
// - Hashed build files (/_next/static/) never change, so they are served from
//   the cache first.
// - API calls and Supabase are never cached here. The app keeps its own offline
//   copy of your data in IndexedDB (lib/offline-storage.ts).

const CACHE_PREFIX = 'gainai-shell-'
const CACHE_VERSION = 'v6'
const CACHE_NAME = `${CACHE_PREFIX}${CACHE_VERSION}`

const APP_ASSETS = [
  '/manifest.json',
  '/logo.png',
  '/logo-192.png',
  '/logo-512.png',
  '/apple-icon.png',
  '/icon-dark-32x32.png',
  '/icon-light-32x32.png',
  '/icon.svg',
]

// Every page of the app. Keep this list in sync with app/(app)/**/page.tsx
const APP_PAGES = [
  '/',
  '/dashboard',
  '/food-scanner',
  '/body-scanner',
  '/progress',
  '/profile',
  '/install',
  '/download',
  '/offline',
]
const OFFLINE_PAGE = '/offline'

const EXCLUDED_PATHS = ['/api/', '/auth/', '/checkout/']
// How long to wait for the network before showing the saved copy of a page
const NAVIGATION_TIMEOUT_MS = 5000
// Saved pages are refreshed at most this often while the app is open online
const PAGE_REFRESH_INTERVAL_MS = 30 * 60 * 1000

let lastPageRefresh = 0
let pageRefresh = null

function isExcluded(url) {
  return EXCLUDED_PATHS.some((path) => url.pathname.startsWith(path)) || url.pathname.includes('supabase')
}

function isHashedBuildFile(url) {
  return url.pathname.startsWith('/_next/static/')
}

function isCacheableAsset(request, url) {
  return isHashedBuildFile(url) || APP_ASSETS.includes(url.pathname) || ['style', 'script', 'font', 'image', 'manifest'].includes(request.destination)
}

// Pages are saved under their path alone, so /dashboard?x=1 and /dashboard share one copy
function pageKey(pathname) {
  const clean = pathname !== '/' && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname
  return new URL(clean, self.location.origin).href
}

function canStore(response) {
  return response && response.ok && response.type === 'basic' && !response.redirected
}

async function put(cache, key, response) {
  if (!canStore(response)) return
  try {
    await cache.put(key, response)
  } catch {
    // Some responses cannot be stored (for example Vary: *). The app still works online.
  }
}

// Find the same-origin build files and images a page's HTML needs
function findPageAssets(html) {
  const found = new Set()
  // Script, style, font and chunk paths, also when written inside inline scripts
  for (const match of html.matchAll(/\/?_next\/static\/[^"'\\\s)]+/g)) {
    found.add(match[0].startsWith('/') ? match[0] : `/${match[0]}`)
  }
  // Images from /public
  for (const match of html.matchAll(/(?:src|href)="(\/[^"/][^"]*\.(?:png|jpe?g|webp|svg|gif|ico))"/g)) {
    found.add(match[1])
  }
  return [...found].map((path) => path.replace(/&amp;/g, '&'))
}

async function saveAsset(cache, path) {
  try {
    const url = new URL(path, self.location.origin)
    // Hashed build files never change: skip the download if we already have it
    if (isHashedBuildFile(url) && (await cache.match(url.href))) return
    const response = await fetch(url.href, { cache: 'no-cache' })
    await put(cache, url.href, response)
  } catch {
    // Ignore: one missing file should not stop the other pages from being saved
  }
}

async function savePage(cache, path) {
  try {
    const response = await fetch(path, { cache: 'no-store', credentials: 'same-origin' })
    if (!canStore(response)) return
    const html = await response.clone().text()
    await put(cache, pageKey(path), response)
    await Promise.all(findPageAssets(html).map((asset) => saveAsset(cache, asset)))
  } catch {
    // Offline or the page failed: keep the copy we already have
  }
}

// Save (or refresh) every app page and the files it needs
function refreshPages(force) {
  if (pageRefresh) return pageRefresh
  if (!force && Date.now() - lastPageRefresh < PAGE_REFRESH_INTERVAL_MS) return Promise.resolve()

  pageRefresh = (async () => {
    const cache = await caches.open(CACHE_NAME)
    await Promise.all(APP_PAGES.map((path) => savePage(cache, path)))
    lastPageRefresh = Date.now()
  })().finally(() => {
    pageRefresh = null
  })
  return pageRefresh
}

function offlineHtml() {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline | GainAI</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;background:#fff;color:#16181d;text-align:center;padding:24px}@media(prefers-color-scheme:dark){body{background:#16181d;color:#f4f4f5}}button{margin-top:16px;padding:12px 20px;border:0;border-radius:12px;background:#22a35a;color:#0b1f12;font-weight:600;font-size:15px}</style></head>
<body><main><h1>You are offline</h1><p>Connect to the internet once to save GainAI on this device.</p><button onclick="location.reload()">Try again</button></main></body></html>`,
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
  )
}

function fetchPage(request, key) {
  return fetch(request, { cache: 'no-store' }).then(async (response) => {
    // Keep the saved copy fresh with every successful visit
    const cache = await caches.open(CACHE_NAME)
    await put(cache, key, response.clone())
    return response
  })
}

async function handleNavigation(network, key) {
  const cache = await caches.open(CACHE_NAME)
  const cached = await cache.match(key, { ignoreVary: true })
  if (cached) {
    // Prefer the network, but do not leave the user waiting on a bad connection
    const timeout = new Promise((resolve) => setTimeout(() => resolve(null), NAVIGATION_TIMEOUT_MS))
    try {
      const winner = await Promise.race([network, timeout])
      return winner || cached
    } catch {
      return cached
    }
  }

  try {
    return await network
  } catch {
    const fallback = await cache.match(pageKey(OFFLINE_PAGE), { ignoreVary: true })
    return fallback || offlineHtml()
  }
}

async function handleAsset(request, url) {
  const cache = await caches.open(CACHE_NAME)

  if (isHashedBuildFile(url)) {
    const cached = await cache.match(request, { ignoreVary: true })
    if (cached) return cached
    const response = await fetch(request)
    await put(cache, request, response.clone())
    return response
  }

  try {
    const response = await fetch(request, { cache: 'no-cache' })
    await put(cache, request, response.clone())
    return response
  } catch {
    const cached = await cache.match(request, { ignoreVary: true, ignoreSearch: true })
    return cached || Response.error()
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME)
    await cache.addAll(APP_ASSETS)
    // Save every page now, so the app works offline right after the first visit
    await refreshPages(true)
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys()
    await Promise.all(names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME).map((name) => caches.delete(name)))
    await self.clients.claim()
  })())
})

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting()
  // Sent by the app when it opens online, so saved pages match the latest deploy
  if (event.data?.type === 'REFRESH_PAGES') event.waitUntil(refreshPages(false))
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin || isExcluded(url)) return

  // In-app navigation data (React Server Components). Not cached: when it fails
  // offline, Next.js falls back to a full page load, which is served below.
  if (request.headers.has('RSC') || request.headers.has('Next-Router-Prefetch')) return

  if (request.mode === 'navigate') {
    const key = pageKey(url.pathname)
    const network = fetchPage(request, key)
    // Let the refresh finish even when the saved copy is shown first
    event.waitUntil(network.catch(() => undefined))
    event.respondWith(handleNavigation(network, key))
    return
  }

  if (isCacheableAsset(request, url)) {
    event.respondWith(handleAsset(request, url))
  }
})
