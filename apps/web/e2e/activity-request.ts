import { ignoreRejection } from '@zgeoff/std';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { gameReplies } from '../src/fight/game-replies';

export const visit =
  document.querySelector<HTMLMetaElement>('meta[name="activity-visit"]')?.content ?? '';

const signIn = new AbortController();

window.addEventListener('pagehide', (event) => {
  if (event.persisted || !isCurrent()) {
    return;
  }

  signIn.abort();

  ignoreRejection(
    fetch('/release', {
      method: 'POST',
      keepalive: true,
      redirect: 'error',
      headers: { 'x-activity-visit': visit },
    }),
    'The preview expires abandoned visits.',
  );
});

export function isCurrent() {
  return !signIn.signal.aborted;
}

let activity = 1;
let renewed = 0;

function markActive() {
  activity += 1;
}

for (const event of ['pointerdown', 'keydown', 'pageshow']) {
  globalThis.addEventListener(event, markActive);
}

export async function requestVisit(request: Request) {
  if (!isCurrent()) {
    throw new Error('Visit ended');
  }

  const generation = activity;

  if (generation === renewed) {
    request.headers.set('x-activity-background', '1');
  }

  const response = await fetch(request, { credentials: 'same-origin' });

  if (response.ok) {
    renewed = Math.max(renewed, generation);
  }

  if (response.status === 403 && response.headers.has('x-activity-ended')) {
    signIn.abort();
    globalThis.dispatchEvent(new Event('activity-ended'));
  }

  return response;
}

export async function post(path: string, input: unknown) {
  const result = await requestVisit(
    new Request(path, {
      method: 'POST',
      headers: { 'x-activity-visit': visit, 'content-type': 'application/json', 'x-vers-app': '1' },
      body: JSON.stringify(input),
      redirect: 'error',
    }),
  );

  if (!result.ok) {
    throw new Error(path);
  }

  const value: unknown = await result.json();

  return value;
}

export function useVisitStatus(avatarID: string) {
  const [status, setStatus] = useState<'live' | 'checking' | 'offline'>('live');
  const generation = useRef(0);

  const checkVisit = useCallback(() => {
    generation.current += 1;

    const current = generation.current;

    setStatus('checking');

    const verify = async () => {
      let valid = false;

      try {
        const reply = await post('/api/game/listAvatars', []);

        const avatars = gameReplies.listAvatars.parse(reply);

        valid = avatars.some((avatar) => avatar.avatarID === avatarID);
      } catch {
        // Only the server's ended header retires a visit.
      }

      if (current === generation.current && isCurrent()) {
        const next = valid ? 'live' : 'offline';

        setStatus(next);
      }
    };

    ignoreRejection(verify(), 'Keep the same visit available for retry.');
  }, [avatarID]);

  useLayoutEffect(() => {
    const hide = (event: PageTransitionEvent) => {
      if (event.isTrusted && event.persisted) {
        generation.current += 1;

        flushSync(() => {
          setStatus('checking');
        });
      }
    };

    const show = (event: PageTransitionEvent) => {
      if (event.isTrusted && event.persisted) {
        checkVisit();
      }
    };

    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', show);

    return () => {
      generation.current += 1;

      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', show);
    };
  }, [checkVisit]);

  return { status, checkVisit };
}

export function subscribeOnline(wake: () => void, connected: () => boolean) {
  const online = () => {
    if (connected()) {
      wake();
    }
  };

  globalThis.addEventListener('online', online);

  return () => {
    globalThis.removeEventListener('online', online);
  };
}

export function createSubscription() {
  let signal: () => void;

  const promise = new Promise<void>((resolve) => {
    signal = resolve;
  });

  return {
    promise,
    resolve: () => {
      signal();
    },
  };
}
