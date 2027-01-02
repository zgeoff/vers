import type { CopyState, GameParts } from '@vers/game-client/game';
import type { Clock } from '@zgeoff/std';
import { toSettledResult } from '@zgeoff/std';
import type { CopyQuestion, CopyWorker } from './types';

const CHECK_EVERY_MS = 3_600_000;

// Safari fails the registration of a page that reloads, and still runs the page's code. By then that
// page is gone, so only a page that stays tries again and reports a second failure.
const REGISTER_AGAIN_MS = 10_000;

type Asked = CopyWorker | null;

interface Registration extends Pick<EventTarget, 'addEventListener'> {
  readonly active: Asked;
  readonly installing: Asked;
  readonly waiting: Asked;
  readonly update: () => Promise<unknown>;
}

interface SavedCopyParts {
  // null in a browser that has no service workers
  readonly register: (() => Promise<Registration>) | null;
  readonly ask: (worker: CopyWorker, question: CopyQuestion) => Promise<boolean>;

  // the path of the page's own script, which one build alone has
  readonly ownFile: string;
  readonly clock: Pick<Clock, 'schedule' | 'sleep'>;

  // the page that the site gives now, and null without an answer
  readonly readNewestPage: () => Promise<string | null>;
  readonly reload: () => void;
  readonly runLater: (task: () => Promise<void>) => void;
}

type SavedCopy = GameParts['copy'] & { readonly start: () => Promise<void> };

// The page's side of the saved game: whether this build is on the device whole, and whether a newer
// one is ready.
export function createSavedCopy(parts: SavedCopyParts): SavedCopy {
  const listeners = new Set<() => void>();
  const followed = new WeakSet<CopyWorker>();

  let registered: Registration | null = null;
  let state: CopyState = { isSaved: false, hasUpdate: false };
  let asked = 0;

  const isOwn = (worker: Asked) =>
    worker === null
      ? Promise.resolve(false)
      : parts.ask(worker, { kind: 'has-file', path: parts.ownFile });

  const refresh = async (registration: Registration) => {
    asked += 1;

    const turn = asked;
    const active = registration.active;
    const waiting = registration.waiting;

    const isActiveOwn = await isOwn(active);
    const isWaitingOwn = await isOwn(waiting);

    // a later look has begun, and its workers are the newer ones
    if (turn !== asked) {
      return;
    }

    // the older build has no page left once this one is the only page, so its set can go
    if (waiting && isWaitingOwn) {
      await parts.ask(waiting, { kind: 'take-over' });
    }

    const next = { isSaved: isActiveOwn, hasUpdate: waiting !== null && !isWaitingOwn };

    if (next.isSaved !== state.isSaved || next.hasUpdate !== state.hasUpdate) {
      state = next;

      for (const tell of listeners) {
        tell();
      }
    }
  };

  const follow = (registration: Registration) => {
    for (const worker of [registration.installing, registration.waiting, registration.active]) {
      if (worker && !followed.has(worker)) {
        followed.add(worker);

        worker.addEventListener('statechange', () => {
          parts.runLater(() => refresh(registration));
        });
      }
    }
  };

  const checkLater = (registration: Registration) => {
    parts.clock.schedule(() => {
      parts.runLater(async () => {
        // it fails with no connection, and the next one asks again
        await toSettledResult(registration.update());
        await refresh(registration);

        checkLater(registration);
      });
    }, CHECK_EVERY_MS);
  };

  // With no connection, a reload opens the build of the active worker, so the newer one takes over
  // first. It refuses while another page of the game is open.
  const giveWay = async (waiting: CopyWorker) => {
    const changed = Promise.withResolvers<void>();

    waiting.addEventListener('statechange', () => {
      changed.resolve();
    });

    const isGranted = await parts.ask(waiting, { kind: 'take-over' });

    if (isGranted) {
      await changed.promise;
    }

    return isGranted;
  };

  return {
    read: () => state,
    subscribe: (onChange) => {
      listeners.add(onChange);

      return () => {
        listeners.delete(onChange);
      };
    },
    update: async () => {
      const waiting = registered?.waiting ?? null;

      // the one that waits can hold this same version, once an older one has the other tabs
      const isOwnWaiting = await isOwn(waiting);

      const isReady = waiting && !isOwnWaiting ? await giveWay(waiting) : false;

      // then it can come only from the site, and a reload without it opens this version again
      if (!isReady) {
        const page = await parts.readNewestPage();

        if (page === null || page.includes(parts.ownFile)) {
          return false;
        }
      }

      parts.reload();

      return true;
    },
    start: async () => {
      if (parts.register === null) {
        return;
      }

      const first = await toSettledResult(parts.register());

      if (first.status === 'rejected') {
        await parts.clock.sleep(REGISTER_AGAIN_MS);
      }

      const registration = first.status === 'fulfilled' ? first.value : await parts.register();

      registered = registration;

      registration.addEventListener('updatefound', () => {
        follow(registration);
      });

      follow(registration);
      checkLater(registration);

      await refresh(registration);
    },
  };
}
