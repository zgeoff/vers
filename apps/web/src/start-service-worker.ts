import { systemClock } from '@zgeoff/std';
import { match } from 'ts-pattern';
import { createSavedBuild } from './play/copy/create-saved-build';
import { isGamePath } from './play/copy/is-game-path';
import { readCopyQuestion } from './play/copy/read-copy-question';
import type { PlayBuild } from './play/copy/types';

declare const self: ServiceWorkerGlobalScope;

// the build writes it in
declare const PLAY_BUILD: PlayBuild;

const saved = createSavedBuild({
  build: PLAY_BUILD,
  sets: {
    readNames: () => caches.keys(),
    remove: (name) => caches.delete(name),
    open: (name) => caches.open(name),
  },
  clock: systemClock,
  origin: location.origin,
  send: (request, init) => fetch(request, init),
});

self.addEventListener('install', (event) => {
  event.waitUntil(saved.write());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(start());
});

self.addEventListener('fetch', (event) => {
  const answer = saved.answer(event.request);

  if (answer !== null) {
    event.respondWith(answer);
  }
});

self.addEventListener('message', (event) => {
  event.waitUntil(answerPage(event));
});

async function start() {
  await saved.removeOthers();

  // the page that brought it here loads the rest of its files through it from now on
  await self.clients.claim();
}

async function answerPage(event: ExtendableMessageEvent) {
  const question = readCopyQuestion(event.data);

  const answer = await match(question)
    .with({ kind: 'has-file' }, (asked) => Promise.resolve(saved.hasFile(asked.path)))
    .with({ kind: 'take-over' }, takeOver)
    .with(null, () => Promise.resolve(false))
    .exhaustive();

  event.ports[0]?.postMessage(answer);
}

async function takeOver(): Promise<boolean> {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });

  const pages = windows.filter((page) => isGamePath(new URL(page.url).pathname));

  if (pages.length > 1) {
    return false;
  }

  await self.skipWaiting();

  return true;
}
