import { APP_NUMBER } from '@vers/device';
import type { GameClient } from '@vers/device';

export function buildGameRequest<Name extends keyof GameClient>(
  origin: string,
  name: Name,
  args: Parameters<GameClient[Name]>,
) {
  return new Request(new URL(`/api/game/${name}`, origin), {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-vers-app': String(APP_NUMBER) },
    body: JSON.stringify(args),
    credentials: 'omit',
    redirect: 'error',
  });
}
