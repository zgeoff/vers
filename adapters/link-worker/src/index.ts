import type { Health, Link } from '@vers/caller';

export function createPageLink(
  port: MessagePort,
  service: 'game' | 'features',
  accountID: string,
  release: string,
): Link<unknown> {
  const health: Health = { service, release, startedAtMs: Date.now() };

  return {
    open: () => {
      port.addEventListener('message', (event: MessageEvent<{ kind: string }>) => {
        if (event.data.kind === 'health') {
          port.postMessage(health);
        } else {
          throw new Error(`Call is not built yet for ${accountID}`);
        }
      });

      port.start();

      return Promise.resolve({
        stop: () => {
          port.close();

          return Promise.resolve();
        },
      });
    },
  };
}

export const systemClock = { now: Date.now };

export function randomBytes(byteCount: number) {
  return crypto.getRandomValues(new Uint8Array(byteCount));
}
