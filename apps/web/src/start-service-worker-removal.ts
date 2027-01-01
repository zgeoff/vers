// The server gives this in place of the game's service worker once the saved copy is switched off. It
// takes the copy off the device, and then itself.
declare const self: ServiceWorkerGlobalScope;

// the build writes it in, because an import that both workers share would split them into chunks, and
// neither can load one
declare const PLAY_SET_PREFIX: string;

// Chromium sometimes keeps the older worker for over a minute after it was told to give way, so the
// files go first
self.addEventListener('install', (event) => {
  event.waitUntil(start());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(finish());
});

// a page asks whether its own files are saved
self.addEventListener('message', (event) => {
  event.ports[0]?.postMessage(false);
});

async function start() {
  await removeSets();

  await self.skipWaiting();
}

async function finish() {
  // the older worker makes an empty set when it looks for a file
  await removeSets();

  await self.registration.unregister();
}

async function removeSets() {
  for (const name of await caches.keys()) {
    if (name.startsWith(PLAY_SET_PREFIX)) {
      await caches.delete(name);
    }
  }
}
