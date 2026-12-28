import { ignoreRejection } from '@zgeoff/std';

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

export async function post(path: string, input: unknown) {
  const result = await fetch(path, {
    method: 'POST',
    headers: { 'x-activity-visit': visit, 'content-type': 'application/json' },
    body: JSON.stringify(input),
    redirect: 'error',
  });

  if (!result.ok) {
    throw new Error(path);
  }

  const value: unknown = await result.json();

  return value;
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
