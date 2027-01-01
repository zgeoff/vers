import { join } from 'node:path';
import type { Settings } from '@vers/service-http';

// The environment that gives a service these settings. Each service reads only its own part of it.
export function buildServiceEnv(settings: Settings, folder: string): Record<string, string> {
  return {
    PORT: '1',
    GIT_SHA: settings.release,
    PUBLIC_KEYS: JSON.stringify(settings.publicKeys),
    FILE: join(folder, `${settings.service}.db`),
    FIGHTS_AT_ONCE: String(settings.fightsAtOnce),
    THREADS: String(settings.threads),
    LOOT_ROOT: Buffer.from(settings.root).toString('hex'),
    SIGNING_KEY: settings.signingKey ?? '',
    ...settings.urls,
  };
}
