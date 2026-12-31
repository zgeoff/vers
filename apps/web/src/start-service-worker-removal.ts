// The server gives this in place of the game's service worker once the saved copy is switched off. It
// takes the copy off the device, and then itself.
declare const self: ServiceWorkerGlobalScope;

// the build writes it in, because an import that both workers share would split them into chunks, and
// neither can load one
declare const PLAY_SET_PREFIX: string;

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(remove());
});

// a page asks whether its own files are saved
self.addEventListener('message', (event) => {
  event.ports[0]?.postMessage(false);
});

async function remove() {
  for (const name of await caches.keys()) {
    if (name.startsWith(PLAY_SET_PREFIX)) {
      await caches.delete(name);
    }
  }

  await self.registration.unregister();
}
