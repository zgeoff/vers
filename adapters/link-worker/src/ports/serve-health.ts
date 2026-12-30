import type { Health } from '@vers/caller';

export function serveHealth(port: MessagePort, service: 'game' | 'features', release: string) {
  const health: Health = { service, release, startedAtMs: Date.now() };

  port.addEventListener('message', (event: MessageEvent<{ kind: string }>) => {
    if (event.data.kind === 'health') {
      port.postMessage(health);
    }
  });
}
