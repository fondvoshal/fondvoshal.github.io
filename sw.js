/*
 * Offline worker of the web version of «ВОШАЛ».
 * tools/build-web.mjs fills in the list of files and a version made from their contents, so every new build is a
 * new worker: the browser installs it in the background and the page offers «Обновить».
 *
 * What it does:
 *   - keeps the screens, styles, fonts and pictures of the package on the device, so the app opens at once and
 *     without a connection;
 *   - never touches the films (they are large and are streamed in pieces by the browser's own player);
 *   - never touches anything of another site.
 */
const VERSION = '101e442783b3'
const CACHE = `voshal-web-${VERSION}`
/** Files of the package, relative to the folder the app is published in. «./» is the page itself. */
const FILES = ["./","assets/alegreya-cyrillic-wght-normal-CU5lb38f.woff2","assets/alegreya-latin-wght-normal-BG9rTJo4.woff2","assets/index-BfjXKwvW.js","assets/index-r46BO3nX.css","assets/onest-cyrillic-wght-normal-DayYxulF.woff2","assets/onest-latin-wght-normal-Dun_Rd-l.woff2","assets/onest-math-wght-normal-Bl4ZGkZl.woff2","assets/onest-symbols-wght-normal-DxQzqQfC.woff2","assets/web-B3R-16Tp.js","assets/web-DdrPn1Zo.js","assets/web-NWGSf9h4.js","assets/web-NYnFWpEY.js","assets/web-ZsnV1W8m.js","brand/hero.jpg","brand/voshal-logo.webp","brand/voshal-sbp-qr.png","icons/icon-192.png","manifest.webmanifest","projects/bedding.jpg","projects/bread.jpg","projects/hot-meals.webp","projects/kids-clothes.webp","projects/orphans.jpg","projects/tarps.webp","projects/tents.jpg","projects/water.jpg"]

const SCOPE = new URL('./', self.location.href)
const SHELL = SCOPE.href
const FILM = /\.(?:mp4|m4v|webm)$/i
const CONTENT_DATA = new URL('content/data.json', SCOPE).pathname
const CONTENT_ACCESS = new URL('content/access.json', SCOPE).pathname
/**
 * Every build published before the pages learned to move to a newer control panel by themselves: opened at the
 * panel's address they show no panel, an older panel kept on the device, or fail to load one. A device that
 * still runs one of them is moved to this version at once, without the «Обновить» question (its page restarts).
 * Pages of later builds do it themselves (see takeUpdatesAtOnce in src/web/offline.ts): nothing is added here.
 */
const TAKE_OVER_FROM = ['4bf1e15f81ef', '68c838716852', '5a153879dc95', 'cd5cd07584da']

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      // «reload»: straight from the host, never an older copy from the browser's own cache.
      await cache.addAll(FILES.map((path) => new Request(new URL(path, SCOPE).href, { cache: 'reload' })))
      const earlier = (await caches.keys()).filter((name) => name.startsWith('voshal-web-')).map((name) => name.slice('voshal-web-'.length))
      if (earlier.some((version) => TAKE_OVER_FROM.includes(version))) await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys()
      await Promise.all(names.filter((name) => name.startsWith('voshal-web-') && name !== CACHE).map((name) => caches.delete(name)))
      await self.clients.claim()
    })(),
  )
})

// The page asks for the new version to take over (the donor pressed «Обновить»).
self.addEventListener('message', (event) => {
  if (event.data === 'activate-now') void self.skipWaiting()
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin || !url.href.startsWith(SCOPE.href)) return
  // What the foundation saved in its control panel: always the newest (the page keeps its own last copy for offline).
  if (url.pathname === CONTENT_DATA) return
  // The sign-in record of the control panel: never an older copy.
  if (url.pathname === CONTENT_ACCESS) return
  // Films: the browser asks for them in pieces (Range) and plays while loading. Left entirely to the network.
  if (request.headers.has('range') || FILM.test(url.pathname)) return

  if (request.mode === 'navigate') {
    // Only the app's own page; any other page of the folder (a document, the «not found» page) comes from the host.
    const isShell = url.pathname === SCOPE.pathname || url.pathname === `${SCOPE.pathname}index.html`
    if (!isShell) return
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE)
        return (await cache.match(SHELL)) ?? fetch(request)
      })(),
    )
    return
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE)
      const stored = await cache.match(request)
      if (stored) return stored
      const response = await fetch(request)
      // Anything of the package opened once (a rarely used set of letters, for example) is there next time offline.
      if (response.status === 200 && response.type === 'basic') void cache.put(request, response.clone()).catch(() => {})
      return response
    })(),
  )
})
