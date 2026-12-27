declare const self: ServiceWorkerGlobalScope;
declare const __ASSETS__: Array<string>;
declare const __REVISION__: string;
const cacheName = `vers-offline-${__REVISION__}`;

self.addEventListener('install', (event) => {
  event.waitUntil(install());
});

async function install() {
  const cache = await caches.open(cacheName);

  await cache.addAll(__ASSETS__);
  await self.skipWaiting();
}

self.addEventListener('activate', (event) => {
  event.waitUntil(activate());
});

async function activate() {
  await self.clients.claim();

  for (const name of await caches.keys()) {
    if (name.startsWith('vers-offline-') && name !== cacheName) {
      await caches.delete(name);
    }
  }
}

self.addEventListener('fetch', (event) => {
  event.respondWith(readAsset(event.request));
});

async function readAsset(request: Request) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);

  return cached ?? new Response(null, { status: 404 });
}
