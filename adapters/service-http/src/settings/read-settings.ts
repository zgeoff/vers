import { pick } from '@zgeoff/std';
import { z } from 'zod';
import type { Settings } from '../types';
import { buildSettingsShape } from './build-settings-shape';
import { commonShape } from './common-shape';
import { urlFields } from './url-fields';

export function readSettings(
  service: Settings['service'],
  environment: Record<string, string | undefined>,
) {
  const checked = z.object(buildSettingsShape(service)).safeParse(environment);

  if (!checked.success) {
    const [first] = checked.error.issues;

    return {
      kind: 'refused',
      field: String(first?.path[0]),
      message: first?.message ?? 'invalid setting',
    } as const;
  }

  const data = z.object(commonShape).parse(environment);
  const urls = z.record(z.string(), z.string()).parse(pick(environment, urlFields[service]));
  const signingKey = 'SIGNING_KEY' in checked.data ? environment['SIGNING_KEY'] : undefined;
  const root = 'LOOT_ROOT' in checked.data ? environment['LOOT_ROOT'] : undefined;

  return {
    kind: 'settings',
    settings: {
      service,
      port: data.PORT,
      file: data.FILE ?? `${service}.db`,
      release: data.GIT_SHA,
      publicKeys: data.PUBLIC_KEYS,
      threads: data.THREADS,
      fightsAtOnce: data.FIGHTS_AT_ONCE,
      root: Uint8Array.from(Buffer.from(root ?? '', 'hex')),
      urls,
      ...(signingKey !== undefined && { signingKey }),
    } satisfies Settings,
  } as const;
}
